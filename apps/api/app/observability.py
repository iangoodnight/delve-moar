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

Tracing defaults off (errors only) to stay within the free quota. The
FastAPI/Starlette/SQLAlchemy/asyncpg integrations are auto-enabled by the SDK.
"""

import logging

import sentry_sdk

from app.config import settings

logger = logging.getLogger("app.observability")


def init_observability() -> None:
    """Initialize Sentry when a DSN is configured; otherwise do nothing.

    Idempotent enough for the single startup call: with no DSN the SDK is never
    initialized, so the app runs exactly as before.
    """
    if not settings.sentry_dsn:
        return

    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        environment=settings.sentry_environment or settings.env,
        release=settings.version,
        traces_sample_rate=settings.sentry_traces_sample_rate,
        send_default_pii=False,
        max_request_body_size="never",
        include_local_variables=False,
    )
    logger.info(
        "[observability] Sentry initialized (environment=%s, release=%s)",
        settings.sentry_environment or settings.env,
        settings.version,
    )
