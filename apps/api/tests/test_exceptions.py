"""Tests for custom exception handlers and get_or_404 helper."""

from pathlib import Path

import pytest
from fastapi import status
from httpx import AsyncClient
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.requests import Request

from app.config import Settings
from app.exceptions import (
    AppError,
    _handle_app_error,
    _handle_http_exception,
    get_or_404,
    session_challenge,
)


def _bare_request() -> Request:
    """Build a minimal request; the AppError handler does not read it."""
    return Request(
        {"type": "http", "method": "GET", "path": "/", "headers": []}
    )


async def test_app_error_handler_returns_correct_shape(
    error_test_client: AsyncClient,
) -> None:
    """AppError raised in a route produces a correctly shaped JSON response."""
    response = await error_test_client.get("/test-app-error")
    assert response.status_code == status.HTTP_418_IM_A_TEAPOT
    body = response.json()
    assert body["status"] == status.HTTP_418_IM_A_TEAPOT
    assert "developerMessage" in body
    assert "userMessage" in body
    assert "errorCode" in body
    assert "moreInfo" in body


async def test_app_error_handler_camel_case(
    error_test_client: AsyncClient,
) -> None:
    """AppError response fields are camelCase, not snake_case."""
    response = await error_test_client.get("/test-app-error")
    body = response.json()
    assert "developer_message" not in body
    assert "user_message" not in body
    assert "error_code" not in body
    assert "more_info" not in body


async def test_app_error_handler_propagates_custom_headers() -> None:
    """AppError.headers are written onto the response (e.g. Retry-After)."""
    exc = AppError(
        status=429,
        developer_message="Rate limit exceeded.",
        user_message="Too many attempts.",
        error_code="RATE_LIMITED",
        headers={"Retry-After": "30"},
    )
    response = await _handle_app_error(_bare_request(), exc)
    assert response.status_code == status.HTTP_429_TOO_MANY_REQUESTS
    assert response.headers["Retry-After"] == "30"


def _unauthenticated(headers: dict[str, str] | None = None) -> AppError:
    return AppError(
        status=401,
        developer_message="Missing or invalid session.",
        user_message="You are not signed in.",
        error_code="UNAUTHENTICATED",
        headers=headers,
    )


async def test_app_error_handler_adds_challenge_to_401() -> None:
    """Every 401 carries a WWW-Authenticate challenge (RFC 9110 15.5.2)."""
    response = await _handle_app_error(_bare_request(), _unauthenticated())
    assert response.status_code == status.HTTP_401_UNAUTHORIZED
    assert response.headers["WWW-Authenticate"] == session_challenge()


async def test_app_error_handler_keeps_a_401s_own_challenge() -> None:
    """A 401 that sets its own WWW-Authenticate is left as it is."""
    exc = _unauthenticated({"WWW-Authenticate": 'Other realm="x"'})
    response = await _handle_app_error(_bare_request(), exc)
    assert response.headers["WWW-Authenticate"] == 'Other realm="x"'


async def test_app_error_handler_challenge_only_on_401() -> None:
    """Other statuses do not get a challenge."""
    exc = AppError(
        status=403,
        developer_message="Forbidden.",
        user_message="Forbidden.",
        error_code="FORBIDDEN",
    )
    response = await _handle_app_error(_bare_request(), exc)
    assert "WWW-Authenticate" not in response.headers


def test_session_challenge_names_the_session_cookie(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The challenge follows the configured session cookie name."""
    monkeypatch.setattr("app.exceptions.settings.session_cookie_name", "sid")
    assert session_challenge() == (
        'Cookie realm="DelveMoar", form-action="/v1/auth/login", '
        "cookie-name=sid"
    )


async def test_validation_error_handler_returns_correct_shape(
    error_test_client: AsyncClient,
) -> None:
    """Invalid query params produce a 422 in the standard ErrorResponse."""
    response = await error_test_client.get("/test-validation-error")
    assert response.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    body = response.json()
    assert body["status"] == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert body["errorCode"] == "VALIDATION_ERROR"
    assert "developerMessage" in body
    assert "userMessage" in body
    assert "moreInfo" in body


async def test_validation_error_no_fastapi_default_shape(
    error_test_client: AsyncClient,
) -> None:
    """422 response does not use FastAPI's default detail array shape."""
    response = await error_test_client.get("/test-validation-error")
    assert "detail" not in response.json()


def test_get_or_404_returns_value() -> None:
    """get_or_404 passes through a non-None value unchanged."""
    assert get_or_404("found", resource="thing", identifier="x") == "found"


def test_get_or_404_raises_app_error_on_none() -> None:
    """get_or_404 raises AppError with status 404 when result is None."""
    with pytest.raises(AppError) as exc_info:
        get_or_404(None, resource="monster", identifier="tarrasque")
    assert exc_info.value.status == status.HTTP_404_NOT_FOUND
    assert exc_info.value.error_code == "RESOURCE_NOT_FOUND"


def test_env_example_matches_settings() -> None:
    """Every Settings field has a corresponding entry in .env.example.

    Prevents .env.example from drifting out of sync when new settings are
    added. Only checks Settings -> .env.example direction; extra keys in
    .env.example (e.g. POSTGRES_USER for Docker Compose) are allowed.
    """
    env_example = Path(__file__).parents[3] / ".env.example"
    env_keys = {
        line.split("=")[0].strip().lower()
        for line in env_example.read_text().splitlines()
        if line.strip() and not line.startswith("#")
    }
    settings_keys = set(Settings.model_fields.keys())
    missing = settings_keys - env_keys
    assert not missing, f"Settings fields missing from .env.example: {missing}"


# ── framework errors (#484) ──────────────────────────────────────────────────

ENVELOPE = {
    "status",
    "developerMessage",
    "userMessage",
    "errorCode",
    "moreInfo",
}


async def test_unknown_route_uses_the_envelope(client: AsyncClient) -> None:
    resp = await client.get("/v1/no-such-route")
    assert resp.status_code == status.HTTP_404_NOT_FOUND
    body = resp.json()
    assert set(body) >= ENVELOPE
    assert body["status"] == status.HTTP_404_NOT_FOUND
    assert body["errorCode"] == "NOT_FOUND"
    # the old shape stays alongside until its deprecation window ends
    assert body["detail"] == "Not Found"
    # ...and the headers say so (#524)
    assert resp.headers["Deprecation"] == "@1796083200"
    assert resp.headers["Sunset"] == "Mon, 01 Mar 2027 00:00:00 GMT"
    assert 'rel="deprecation"' in resp.headers["Link"]


async def test_wrong_method_uses_the_envelope_and_keeps_allow(
    client: AsyncClient,
) -> None:
    resp = await client.post("/health")
    assert resp.status_code == status.HTTP_405_METHOD_NOT_ALLOWED
    assert resp.headers["allow"]
    body = resp.json()
    assert body["errorCode"] == "METHOD_NOT_ALLOWED"
    assert body["detail"] == "Method Not Allowed"
    assert resp.headers["Deprecation"] == "@1796083200"


async def test_other_framework_errors_get_a_generic_code() -> None:
    exc = StarletteHTTPException(status_code=409, detail="Clash")
    response = await _handle_http_exception(_bare_request(), exc)
    assert response.status_code == status.HTTP_409_CONFLICT
    assert b'"errorCode":"HTTP_409"' in bytes(response.body)


async def test_bodyless_framework_status_stays_empty() -> None:
    exc = StarletteHTTPException(status_code=304, headers={"ETag": '"x"'})
    response = await _handle_http_exception(_bare_request(), exc)
    assert response.status_code == status.HTTP_304_NOT_MODIFIED
    assert bytes(response.body) == b""
    assert response.headers["ETag"] == '"x"'
    # no body, so no deprecated detail field to signal
    assert "Deprecation" not in response.headers


async def test_app_errors_carry_no_deprecation_headers() -> None:
    exc = AppError(
        status=404,
        developer_message="No such spell.",
        user_message="Not found.",
        error_code="NOT_FOUND",
    )
    response = await _handle_app_error(_bare_request(), exc)
    assert response.status_code == status.HTTP_404_NOT_FOUND
    assert "Deprecation" not in response.headers


async def test_http_exception_handler_rejects_other_errors() -> None:
    with pytest.raises(TypeError):
        await _handle_http_exception(_bare_request(), ValueError("x"))
