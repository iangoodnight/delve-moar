"""Unit tests for the Sentry error-tracking seam."""

import logging
import uuid
from collections.abc import Iterator
from typing import Any

import pytest
import sentry_sdk
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sentry_sdk.envelope import Envelope
from sentry_sdk.transport import Transport

from app import observability
from app.config import settings
from app.schemas.account import ChangePasswordRequest
from app.schemas.auth import SignupRequest


class _RecordingTransport(Transport):
    """Keeps what the SDK would send in memory instead of sending it."""

    def __init__(self) -> None:
        super().__init__()
        self.envelopes: list[Envelope] = []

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

    def init_recording(**kwargs: Any) -> object:
        return real_init(transport=transport, **kwargs)

    monkeypatch.setattr(settings, "sentry_dsn", "https://key@example.test/1")
    monkeypatch.setattr(sentry_sdk, "init", init_recording)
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
    assert kwargs["traces_sample_rate"] == 0.25
    assert kwargs["send_default_pii"] is False
    assert kwargs["max_request_body_size"] == "never"
    assert kwargs["include_local_variables"] is False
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
    async def _change_password(body: ChangePasswordRequest) -> None:
        raise RuntimeError("boom")

    @test_app.post("/signup")
    async def _signup(body: SignupRequest) -> None:
        raise RuntimeError("boom")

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

    assert changed.status_code == 500
    assert signed_up.status_code == 500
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
