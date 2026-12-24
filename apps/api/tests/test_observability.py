"""Unit tests for the Sentry error-tracking seam."""

import functools
import logging
import uuid
from collections.abc import Iterator
from email.message import EmailMessage
from typing import override

import aiosmtplib
import pytest
import sentry_sdk
from aiosmtplib import (
    SMTPConnectError,
    SMTPRecipientRefused,
    SMTPRecipientsRefused,
)
from fastapi import BackgroundTasks, FastAPI, status
from httpx import ASGITransport, AsyncClient
from sentry_sdk.envelope import Envelope
from sentry_sdk.transport import Transport
from sentry_sdk.types import Event
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app import db, mailer, observability
from app.config import settings
from app.db import DbSession
from app.schemas.account import ChangePasswordRequest
from app.schemas.auth import SignupRequest


class _RecordingTransport(Transport):
    """Keeps what the SDK would send in memory instead of sending it."""

    def __init__(self) -> None:
        super().__init__()
        self.envelopes: list[Envelope] = []

    @override
    def capture_envelope(self, envelope: Envelope) -> None:
        self.envelopes.append(envelope)


@pytest.fixture
def sentry_transport(
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[_RecordingTransport]:
    # init through the seam with only the transport swapped, so the test
    # exercises the options production uses
    transport = _RecordingTransport()
    real_init = sentry_sdk.init

    monkeypatch.setattr(settings, "sentry_dsn", "https://key@example.test/1")
    monkeypatch.setattr(
        sentry_sdk, "init", functools.partial(real_init, transport=transport)
    )
    global_scope = sentry_sdk.get_global_scope()
    previous_client = global_scope.client
    observability.init_observability()
    client = sentry_sdk.get_client()

    yield transport

    # the SDK's integrations stay patched in for the rest of the session; with
    # no active client they pass straight through
    client.close()
    global_scope.set_client(previous_client)


def test_init_is_noop_without_dsn(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "sentry_dsn", "")
    calls: list[dict[str, object]] = []
    monkeypatch.setattr(
        sentry_sdk,
        "init",
        lambda **kwargs: calls.append(kwargs),
    )

    observability.init_observability()

    assert calls == []


def test_init_configures_sdk_when_dsn_set(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    monkeypatch.setattr(settings, "sentry_dsn", "https://key@example.test/1")
    monkeypatch.setattr(settings, "sentry_environment", "")
    monkeypatch.setattr(settings, "env", "production")
    monkeypatch.setattr(settings, "sentry_traces_sample_rate", 0.25)
    calls: list[dict[str, object]] = []
    monkeypatch.setattr(
        sentry_sdk,
        "init",
        lambda **kwargs: calls.append(kwargs),
    )

    with caplog.at_level(logging.INFO, logger="app.observability"):
        observability.init_observability()

    assert len(calls) == 1
    kwargs = calls[0]
    assert kwargs["dsn"] == "https://key@example.test/1"
    # environment falls back to env when sentry_environment is empty
    assert kwargs["environment"] == "production"
    assert kwargs["release"] == settings.version
    assert kwargs["traces_sample_rate"] == settings.sentry_traces_sample_rate
    assert kwargs["send_default_pii"] is False
    assert kwargs["max_request_body_size"] == "never"
    assert kwargs["include_local_variables"] is False
    assert kwargs["before_send"] is observability.before_send
    assert "Sentry initialized" in caplog.text


def test_environment_override_wins_over_env(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "sentry_dsn", "https://key@example.test/1")
    monkeypatch.setattr(settings, "sentry_environment", "staging")
    monkeypatch.setattr(settings, "env", "production")
    calls: list[dict[str, object]] = []
    monkeypatch.setattr(
        sentry_sdk,
        "init",
        lambda **kwargs: calls.append(kwargs),
    )

    observability.init_observability()

    assert calls[0]["environment"] == "staging"


async def test_error_events_carry_no_request_body_values(
    sentry_transport: _RecordingTransport,
) -> None:
    # generated, since events carry each frame's source lines and a literal
    # here could land in them
    current_password = f"current-{uuid.uuid4().hex}"
    new_password = f"new-{uuid.uuid4().hex}"
    email = f"{uuid.uuid4().hex}@example.com"
    password = f"signup-{uuid.uuid4().hex}"

    # routes are added after init, as app.main does, so the SDK instruments them
    test_app = FastAPI()

    @test_app.put("/password")
    async def _change_password(_body: ChangePasswordRequest) -> None:
        msg = "boom"
        raise RuntimeError(msg)

    @test_app.post("/signup")
    async def _signup(_body: SignupRequest) -> None:
        msg = "boom"
        raise RuntimeError(msg)

    async with AsyncClient(
        transport=ASGITransport(app=test_app, raise_app_exceptions=False),
        base_url="http://test",
    ) as client:
        changed = await client.put(
            "/password",
            json={
                "currentPassword": current_password,
                "newPassword": new_password,
            },
        )
        signed_up = await client.post(
            "/signup",
            json={
                "username": "sentry_probe",
                "email": email,
                "password": password,
            },
        )

    assert changed.status_code == status.HTTP_500_INTERNAL_SERVER_ERROR
    assert signed_up.status_code == status.HTTP_500_INTERNAL_SERVER_ERROR
    events = [
        event
        for envelope in sentry_transport.envelopes
        if (event := envelope.get_event()) is not None
    ]
    # one error event per request, so the check below has something to search
    assert sorted(event["transaction"] for event in events) == [
        "/password",
        "/signup",
    ]
    sent = b"".join(
        envelope.serialize() for envelope in sentry_transport.envelopes
    )
    for value in (current_password, new_password, email, password):
        assert value.encode() not in sent


# -- mail (#587) ---------------------------------------------------------------


async def test_error_events_carry_no_console_mail(
    sentry_transport: _RecordingTransport,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    # generated, since events carry each frame's source lines and a literal
    # here could land in them
    email = f"{uuid.uuid4().hex}@example.com"
    token = f"token-{uuid.uuid4().hex}"
    probe = f"probe-{uuid.uuid4().hex}"
    monkeypatch.setattr(settings, "mailer_transport", "console")
    # app.main logs the app's loggers at INFO, the level at which the SDK
    # makes breadcrumbs of them
    caplog.set_level(logging.INFO, logger="app")

    # routes are added after init, as app.main does, so the SDK instruments them
    test_app = FastAPI()

    @test_app.post("/reset")
    async def _reset() -> None:
        logging.getLogger("app.probe").info(probe)
        await mailer.send_password_reset_email(email, token)
        msg = "boom"
        raise RuntimeError(msg)

    async with AsyncClient(
        transport=ASGITransport(app=test_app, raise_app_exceptions=False),
        base_url="http://test",
    ) as client:
        assert (
            await client.post("/reset")
        ).status_code == status.HTTP_500_INTERNAL_SERVER_ERROR

    # the console transport still logs the message, which staging reads
    assert token in caplog.text
    events = [
        event
        for envelope in sentry_transport.envelopes
        if (event := envelope.get_event()) is not None
    ]
    assert len(events) == 1
    # other app logs still make breadcrumbs, so the check below can fail
    breadcrumbs = events[0]["breadcrumbs"]
    assert isinstance(breadcrumbs, dict)
    assert probe in [crumb.get("message") for crumb in breadcrumbs["values"]]
    sent = b"".join(
        envelope.serialize() for envelope in sentry_transport.envelopes
    )
    for value in (email, token):
        assert value.encode() not in sent


def _refused(address: str) -> SMTPRecipientsRefused:
    """The error aiosmtplib raises when the server refuses ``address``."""
    return SMTPRecipientsRefused(
        [
            SMTPRecipientRefused(
                550, f"5.1.1 <{address}>: Recipient address rejected", address
            )
        ]
    )


def test_scrub_replaces_smtp_reply_text() -> None:
    error = _refused(f"{uuid.uuid4().hex}@example.com")
    event: Event = {
        "exception": {
            "values": [{"type": "SMTPRecipientsRefused", "value": str(error)}]
        }
    }

    scrubbed = observability.scrub_mail_errors(
        event, {"exc_info": (type(error), error, None)}
    )

    assert scrubbed["exception"]["values"][0]["value"] == (
        "SMTPRecipientsRefused, 550 5.1.1 (addresses hidden)"
    )


def test_scrub_leaves_smtp_errors_without_a_reply_alone() -> None:
    # a refused connection names the mail server, never a person
    error = SMTPConnectError(
        "Error connecting to smtp.example.test on port 587"
    )
    event: Event = {
        "exception": {
            "values": [{"type": "SMTPConnectError", "value": str(error)}]
        }
    }

    scrubbed = observability.scrub_mail_errors(
        event, {"exc_info": (type(error), error, None)}
    )

    assert scrubbed["exception"]["values"][0]["value"] == str(error)


async def test_error_events_carry_no_refused_address(
    sentry_transport: _RecordingTransport,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # generated, since events carry each frame's source lines and a literal
    # here could land in them
    email = f"{uuid.uuid4().hex}@example.com"
    token = f"token-{uuid.uuid4().hex}"
    monkeypatch.setattr(settings, "mailer_transport", "smtp")

    async def refuse(message: EmailMessage, **_: object) -> None:
        raise _refused(str(message["To"]))

    monkeypatch.setattr(aiosmtplib, "send", refuse)

    test_app = FastAPI()

    @test_app.post("/reset")
    async def _reset(background_tasks: BackgroundTasks) -> None:
        # as the auth routes do, the email goes out after the response
        background_tasks.add_task(
            mailer.send_password_reset_email, email, token
        )

    async with AsyncClient(
        transport=ASGITransport(app=test_app, raise_app_exceptions=False),
        base_url="http://test",
    ) as client:
        await client.post("/reset")

    events = [
        event
        for envelope in sentry_transport.envelopes
        if (event := envelope.get_event()) is not None
    ]
    # the failed delivery is reported, so the check below has something to
    # search, and still says what failed
    assert [
        entry["value"]
        for event in events
        for entry in event["exception"]["values"]
    ] == ["SMTPRecipientsRefused, 550 5.1.1 (addresses hidden)"]
    sent = b"".join(
        envelope.serialize() for envelope in sentry_transport.envelopes
    )
    for value in (email, token):
        assert value.encode() not in sent


# -- database errors (#588) ---------------------------------------------------


class _DriverError(Exception):
    """Stands in for asyncpg's error, with the attributes it carries."""

    sqlstate = "23505"
    constraint_name = "uq_users_email"


def _database_error_event(value: str) -> tuple[Event, dict[str, object]]:
    """An event and hint for a unique violation whose text quotes ``value``."""
    driver = _DriverError(
        "duplicate key value violates unique constraint\n"
        f"DETAIL:  Key (email)=({value}) already exists."
    )
    adapter = RuntimeError(f"<class 'UniqueViolationError'>: {driver}")
    adapter.__cause__ = driver
    error = DBAPIError.instance(
        "INSERT INTO users (email) VALUES ($1)",
        (value,),
        adapter,
        Exception,
        hide_parameters=True,
    )
    event: Event = {
        "exception": {
            "values": [
                {"type": "_DriverError", "value": str(driver)},
                {"type": "RuntimeError", "value": str(adapter)},
                {"type": "DBAPIError", "value": str(error)},
            ]
        }
    }
    return event, {"exc_info": (type(error), error, None)}


def test_scrub_replaces_database_error_text() -> None:
    value = f"{uuid.uuid4().hex}@example.com"
    event, hint = _database_error_event(value)

    scrubbed = observability.scrub_database_errors(event, hint)

    texts = [entry["value"] for entry in scrubbed["exception"]["values"]]
    assert all(value not in text for text in texts)
    # still says what failed, and where
    assert texts[0] == (
        "_DriverError, SQLSTATE 23505, constraint uq_users_email "
        "[SQL: INSERT INTO users (email) VALUES ($1)] (values hidden)"
    )
    assert len(set(texts)) == 1


def test_scrub_finds_a_database_error_behind_another() -> None:
    value = f"{uuid.uuid4().hex}@example.com"
    _, db_hint = _database_error_event(value)
    database_error = db_hint["exc_info"][1]  # type: ignore[index]
    wrapper = ValueError(f"could not save: {database_error}")
    wrapper.__cause__ = database_error
    event: Event = {
        "exception": {"values": [{"type": "ValueError", "value": str(wrapper)}]}
    }

    scrubbed = observability.scrub_database_errors(
        event, {"exc_info": (ValueError, wrapper, None)}
    )

    assert value not in scrubbed["exception"]["values"][0]["value"]


def test_scrub_summarizes_an_error_without_a_statement() -> None:
    # a failed connect raises a database error that ran no statement
    error = DBAPIError.instance(
        None, None, _DriverError("connection refused"), Exception
    )
    event: Event = {
        "exception": {
            "values": [{"type": "DBAPIError", "value": "connection refused"}]
        }
    }

    scrubbed = observability.scrub_database_errors(
        event, {"exc_info": (type(error), error, None)}
    )

    assert scrubbed["exception"]["values"][0]["value"] == (
        "_DriverError, SQLSTATE 23505, constraint uq_users_email "
        "(values hidden)"
    )


def test_scrub_leaves_other_errors_alone() -> None:
    error = RuntimeError("boom")
    event: Event = {
        "exception": {"values": [{"type": "RuntimeError", "value": "boom"}]}
    }

    scrubbed = observability.scrub_database_errors(
        event, {"exc_info": (RuntimeError, error, None)}
    )

    assert scrubbed["exception"]["values"][0]["value"] == "boom"


async def test_database_error_events_carry_no_values(
    sentry_transport: _RecordingTransport,
    test_schema: str,
) -> None:
    # generated, since events carry each frame's source lines and a literal
    # here could land in them
    duplicate = f"{uuid.uuid4().hex}@example.com"
    not_a_number = f"nan-{uuid.uuid4().hex}"

    original_factory = db.sessions.current
    # the engine production builds, against the test database
    db.init_db(test_schema)
    try:
        test_app = FastAPI()

        @test_app.post("/duplicate")
        async def _duplicate(session: DbSession) -> None:
            await session.execute(
                text("CREATE TEMP TABLE probe (k text UNIQUE)")
            )
            for _ in range(2):
                await session.execute(
                    text("INSERT INTO probe VALUES (:k)"), {"k": duplicate}
                )

        @test_app.post("/cast")
        async def _cast(session: DbSession) -> None:
            await session.execute(
                text("SELECT CAST(:k AS integer)"), {"k": not_a_number}
            )

        async with AsyncClient(
            transport=ASGITransport(app=test_app, raise_app_exceptions=False),
            base_url="http://test",
        ) as client:
            assert (
                await client.post("/duplicate")
            ).status_code == status.HTTP_500_INTERNAL_SERVER_ERROR
            assert (
                await client.post("/cast")
            ).status_code == status.HTTP_500_INTERNAL_SERVER_ERROR
    finally:
        factory = db.sessions.current
        db.sessions.current = original_factory
        if factory is not None:
            await factory.kw["bind"].dispose()

    events = {
        event["transaction"]: event
        for envelope in sentry_transport.envelopes
        if (event := envelope.get_event()) is not None
    }
    # one error event per request, so the check below has something to search
    assert sorted(events) == ["/cast", "/duplicate"]
    sent = b"".join(
        envelope.serialize() for envelope in sentry_transport.envelopes
    )
    for value in (duplicate, not_a_number):
        assert value.encode() not in sent
    # the summary still names the statement and the broken constraint
    texts = [
        entry["value"] for entry in events["/duplicate"]["exception"]["values"]
    ]
    assert all("probe_k_key" in t and "INSERT INTO probe" in t for t in texts)
