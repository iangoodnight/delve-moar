"""Error tracking seam (#167).

A small seam (like ``app.mailer``) that initializes Sentry for the API. It
stays inert until ``settings.sentry_dsn`` is set, so local dev, CI, and tests
never emit events; production sets ``SENTRY_DSN`` as a secret.

An error event carries the exception (type, message, stack trace with source
lines) and the request's method, URL, and headers, but neither the request body
nor any variable values (#574). ``send_default_pii=False`` keeps cookies, auth
and client-IP headers, and user identity off events, but on its own it lets the
SDK send the body twice over:

- The SDK attaches JSON request bodies whatever ``send_default_pii`` says, and
  its scrubber only drops keys with exact names such as ``password``, so
  ``currentPassword``, ``newPassword``, and ``email`` arrive in plaintext.
  ``max_request_body_size="never"`` keeps bodies off.
- Each stack frame carries its local variables, and FastAPI's request handling
  frames hold the body again (raw bytes, parsed JSON, the request model),
  beyond the scrubber's reach. ``include_local_variables=False`` keeps variable
  values off; frames keep their source lines.

A database error's message can quote the values its statement was given (#588).
The engine hides SQLAlchemy's own list of bound parameters (``app.db``), but
Postgres names a duplicate key in its DETAIL line, and asyncpg quotes an
argument it cannot encode. So ``before_send`` replaces the text of every
exception in such an event with a summary that holds no values: the driver's
error, its SQLSTATE and constraint, and the parameterized statement.

The console mail transport logs every email it would send, the recipient's
address and the message with its link and token included, because staging and
a self-hosted instance without SMTP read the links from the logs (#587). The
SDK's logging integration records the app's INFO logs as breadcrumbs, and a
later error event in the same request carries them, so the mailer's logger is
ignored: no breadcrumbs or events from it, and no Sentry Logs either, should
those ever be turned on.

The SMTP transport's errors can quote an address too: a refused recipient
carries its address, and a mail server's reply often echoes one. Delivery runs
in a background task after the response, so nothing catches the error and the
SDK reports it. So ``before_send`` also replaces the text of every exception in
an event whose chain holds an SMTP error with a server's reply, keeping only the
error's class and the reply codes (#587). An SMTP error with no reply, such as a
refused connection, names the mail server rather than a person, and keeps its
text.

Tracing defaults off (errors only) to stay within the free quota. The
FastAPI/Starlette/SQLAlchemy/asyncpg integrations are auto-enabled by the SDK.
"""

import logging
import re
from collections.abc import Iterator, Sequence

import sentry_sdk
from aiosmtplib import SMTPRecipientsRefused, SMTPResponseException
from sentry_sdk.integrations.logging import (
    ignore_logger,
    ignore_logger_for_sentry_logs,
)
from sentry_sdk.types import Event, Hint
from sqlalchemy.exc import DBAPIError

from app import mailer
from app.config import settings

logger = logging.getLogger("app.observability")

# a reply's enhanced status code (RFC 3463), such as the 5.1.1 of a mailbox
# that does not exist; it never holds an address
_ENHANCED_STATUS = re.compile(r"[245]\.\d{1,3}\.\d{1,3}\b")


def _chain(error: BaseException | None) -> Iterator[BaseException]:
    """Walk an exception's chain, starting with the exception itself.

    Follows ``__cause__`` and ``__context__``, so an error that the app
    wrapped, or that was being handled when another error rose, still counts.

    Args:
        error: The exception an event was captured from, if any.

    Yields:
        Each exception in the chain, once.
    """
    seen: set[int] = set()
    while error is not None and id(error) not in seen:
        yield error
        seen.add(id(error))
        error = error.__cause__ or error.__context__


def _replace_exception_values(event: Event, summary: str) -> Event:
    """Give every exception in an event the same text.

    Args:
        event: The event the SDK is about to send.
        summary: The text that replaces each exception's own.

    Returns:
        The event, changed in place.
    """
    for exception in event.get("exception", {}).get("values", []):
        exception["value"] = summary
    return event


def _database_error(error: BaseException | None) -> DBAPIError | None:
    """Find a SQLAlchemy database error in an exception's chain.

    Args:
        error: The exception an event was captured from, if any.

    Returns:
        The first ``DBAPIError`` in the chain, or None when there is none.
    """
    return next((e for e in _chain(error) if isinstance(e, DBAPIError)), None)


def _describe(error: DBAPIError) -> str:
    """Summarize a database error without the values its statement was given.

    SQLAlchemy's asyncpg adapter chains the driver's own error behind the one
    it raises; that error names the failure and, for a constraint violation,
    the constraint. The statement is parameterized, so it holds placeholders
    such as ``$1``, never values.

    Args:
        error: The SQLAlchemy database error to summarize.

    Returns:
        The driver error's class, its SQLSTATE and constraint name when the
        driver gives them, and the statement when there is one.
    """
    orig = error.orig
    driver = (orig.__cause__ if orig is not None else None) or orig or error
    parts = [type(driver).__name__]
    sqlstate = getattr(driver, "sqlstate", None) or getattr(
        orig, "sqlstate", None
    )
    if sqlstate:
        parts.append(f"SQLSTATE {sqlstate}")
    constraint = getattr(driver, "constraint_name", None)
    if constraint:
        parts.append(f"constraint {constraint}")
    summary = ", ".join(parts)
    # an error raised outside a statement, such as a failed connect, has none
    if error.statement:
        summary += f" [SQL: {error.statement}]"
    return f"{summary} (values hidden)"


def _scrub_database_errors(event: Event, hint: Hint) -> Event:
    """Keep the values a failed statement was given out of an error event.

    Only events captured from an exception whose chain holds a database error
    change: every exception in them, the driver's included, gets the same
    value-free summary, since each one's message can quote the values. Other
    events pass through untouched.

    Args:
        event: The event the SDK is about to send.
        hint: The SDK's hint, holding ``exc_info`` for exception events.

    Returns:
        The event, with database error text replaced where there was any.
    """
    exc_info = hint.get("exc_info")
    error = _database_error(exc_info[1] if exc_info else None)
    if error is None:
        return event
    return _replace_exception_values(event, _describe(error))


def _mail_error(
    error: BaseException | None,
) -> SMTPResponseException | SMTPRecipientsRefused | None:
    """Find an SMTP error that carries a mail server's reply in a chain.

    Args:
        error: The exception an event was captured from, if any.

    Returns:
        The first SMTP reply error in the chain, a refused recipient or any
        other reply the server sent, or None when there is none.
    """
    return next(
        (
            e
            for e in _chain(error)
            if isinstance(e, (SMTPResponseException, SMTPRecipientsRefused))
        ),
        None,
    )


def _describe_mail(error: SMTPResponseException | SMTPRecipientsRefused) -> str:
    """Summarize an SMTP error without the addresses its text can quote.

    A refused recipient carries its address, and the server's reply text
    often echoes one, so the summary keeps only the error's class and each
    reply's code, with its enhanced status code when the reply starts with
    one.

    Args:
        error: The SMTP error to summarize.

    Returns:
        The summary, such as
        ``SMTPRecipientsRefused, 550 5.1.1 (addresses hidden)``.
    """
    replies: Sequence[SMTPResponseException] = (
        error.recipients
        if isinstance(error, SMTPRecipientsRefused)
        else [error]
    )
    codes = []
    for reply in replies:
        status = _ENHANCED_STATUS.match(reply.message)
        codes.append(f"{reply.code} {status[0]}" if status else f"{reply.code}")
    return f"{type(error).__name__}, {', '.join(codes)} (addresses hidden)"


def _scrub_mail_errors(event: Event, hint: Hint) -> Event:
    """Keep the addresses an SMTP error can quote out of an error event.

    Only events captured from an exception whose chain holds an SMTP error
    with a server's reply change: every exception in them gets the same
    address-free summary. Other events pass through untouched, an SMTP error
    without a reply included.

    Args:
        event: The event the SDK is about to send.
        hint: The SDK's hint, holding ``exc_info`` for exception events.

    Returns:
        The event, with SMTP error text replaced where there was any.
    """
    exc_info = hint.get("exc_info")
    error = _mail_error(exc_info[1] if exc_info else None)
    if error is None:
        return event
    return _replace_exception_values(event, _describe_mail(error))


def _before_send(event: Event, hint: Hint) -> Event:
    """Scrub an error event before the SDK sends it.

    Args:
        event: The event the SDK is about to send.
        hint: The SDK's hint, holding ``exc_info`` for exception events.

    Returns:
        The event, without the values of a failed database statement (#588)
        or the addresses in an SMTP error (#587).
    """
    return _scrub_mail_errors(_scrub_database_errors(event, hint), hint)


def init_observability() -> None:
    """Initialize Sentry when a DSN is configured; otherwise do nothing.

    Idempotent enough for the single startup call: with no DSN the SDK is never
    initialized, so the app runs exactly as before.
    """
    if not settings.sentry_dsn:
        return

    ignore_logger(mailer.logger.name)
    ignore_logger_for_sentry_logs(mailer.logger.name)
    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        environment=settings.sentry_environment or settings.env,
        release=settings.version,
        traces_sample_rate=settings.sentry_traces_sample_rate,
        send_default_pii=False,
        max_request_body_size="never",
        include_local_variables=False,
        before_send=_before_send,
    )
    logger.info(
        "[observability] Sentry initialized (environment=%s, release=%s)",
        settings.sentry_environment or settings.env,
        settings.version,
    )
