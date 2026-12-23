"""CORS policy tests.

The API sends credentials (session + CSRF cookies), so the middleware must
advertise an explicit, least-privilege policy rather than "*". Allowed
origins stay configurable via CORS_ALLOWED_ORIGINS (the default here is the
local web origin); a "*" origin is rejected outright. CORS_ALLOWED_ORIGIN_REGEX
adds the origins a pattern matches as a whole, such as staging's pull request
previews, and a pattern loose enough to match unrelated origins is rejected.
"""

import pytest
from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from httpx import ASGITransport, AsyncClient, Response
from pydantic import ValidationError

from app.config import Settings
from app.cors import cors_options

ALLOWED_ORIGIN = "http://localhost:5173"


async def test_preflight_allows_configured_origin(client: AsyncClient) -> None:
    response = await client.options(
        "/health",
        headers={
            "Origin": ALLOWED_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-csrf-token",
        },
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert response.headers["access-control-allow-credentials"] == "true"


async def test_preflight_advertises_narrowed_methods_and_headers(
    client: AsyncClient,
) -> None:
    response = await client.options(
        "/health",
        headers={
            "Origin": ALLOWED_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-csrf-token",
        },
    )
    methods = response.headers["access-control-allow-methods"].upper()
    assert "*" not in methods
    for method in ("GET", "POST", "PUT", "PATCH", "DELETE"):
        assert method in methods

    headers = response.headers["access-control-allow-headers"].lower()
    assert "*" not in headers
    assert "content-type" in headers
    assert "x-csrf-token" in headers


async def test_preflight_allows_if_match_for_conditional_writes(
    client: AsyncClient,
) -> None:
    # The SPA sends If-Match on a campaign PATCH; it is not a safelisted
    # header, so the preflight must allow it or the browser blocks the write.
    response = await client.options(
        "/health",
        headers={
            "Origin": ALLOWED_ORIGIN,
            "Access-Control-Request-Method": "PATCH",
            "Access-Control-Request-Headers": (
                "content-type,if-match,x-csrf-token"
            ),
        },
    )
    assert response.status_code == status.HTTP_200_OK
    headers = response.headers["access-control-allow-headers"].lower()
    assert "if-match" in headers


async def test_preflight_rejects_unconfigured_origin(
    client: AsyncClient,
) -> None:
    response = await client.options(
        "/health",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert "access-control-allow-origin" not in response.headers


async def test_actual_request_echoes_origin_and_credentials(
    client: AsyncClient,
) -> None:
    response = await client.get("/health", headers={"Origin": ALLOWED_ORIGIN})
    assert response.status_code == status.HTTP_200_OK
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert response.headers["access-control-allow-credentials"] == "true"


def test_wildcard_cors_origin_is_rejected(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # A "*" origin is incompatible with credentialed CORS and must fail fast.
    monkeypatch.setenv("CORS_ALLOWED_ORIGINS", "*")
    with pytest.raises(ValidationError, match="CORS_ALLOWED_ORIGINS"):
        Settings()


PREVIEW_PATTERN = r"^https://pr-[0-9]+\.staging\.delvemoar\.com$"
PREVIEW_ORIGIN = "https://pr-12.staging.delvemoar.com"


def _app_with_pattern(pattern: str) -> FastAPI:
    """Build an app with the API's CORS policy and an origin pattern."""
    settings = Settings(
        cors_allowed_origins=[ALLOWED_ORIGIN],
        cors_allowed_origin_regex=pattern,
    )
    app = FastAPI()
    app.add_middleware(CORSMiddleware, **cors_options(settings))

    @app.get("/ping")
    async def ping() -> dict[str, bool]:
        return {"ok": True}

    return app


async def _preflight(app: FastAPI, origin: str) -> Response:
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://t") as client:
        return await client.options(
            "/ping",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type,x-csrf-token",
            },
        )


async def test_origin_pattern_allows_a_matching_origin() -> None:
    response = await _preflight(
        _app_with_pattern(PREVIEW_PATTERN), PREVIEW_ORIGIN
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.headers["access-control-allow-origin"] == PREVIEW_ORIGIN
    assert response.headers["access-control-allow-credentials"] == "true"


@pytest.mark.parametrize(
    "origin",
    [
        "https://pr-12.staging.delvemoar.com.example.com",
        "https://pr-x.staging.delvemoar.com",
        "http://pr-12.staging.delvemoar.com",
        "https://delvemoar-abc123-team.vercel.app",
        "https://staging.delvemoar.com",
    ],
)
async def test_origin_pattern_refuses_every_other_origin(origin: str) -> None:
    response = await _preflight(_app_with_pattern(PREVIEW_PATTERN), origin)
    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert "access-control-allow-origin" not in response.headers


async def test_origin_pattern_keeps_the_listed_origins() -> None:
    response = await _preflight(
        _app_with_pattern(PREVIEW_PATTERN), ALLOWED_ORIGIN
    )
    assert response.status_code == status.HTTP_200_OK
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN


def test_blank_origin_pattern_is_unset(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CORS_ALLOWED_ORIGIN_REGEX", "")
    assert Settings().cors_allowed_origin_regex is None


@pytest.mark.parametrize(
    "pattern",
    [
        r"https://pr-[0-9]+\.staging\.delvemoar\.com$",  # no ^
        r"^https://pr-[0-9]+\.staging\.delvemoar\.com",  # no $
        r"^http://pr-[0-9]+\.staging\.delvemoar\.com$",  # not https
    ],
)
def test_origin_pattern_must_match_a_whole_https_origin(
    pattern: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CORS_ALLOWED_ORIGIN_REGEX", pattern)
    with pytest.raises(ValidationError, match="start it with"):
        Settings()


def test_origin_pattern_must_compile(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CORS_ALLOWED_ORIGIN_REGEX", r"^https://pr-[0-9+$")
    with pytest.raises(ValidationError, match="does not compile"):
        Settings()


@pytest.mark.parametrize(
    "pattern", [r"^https://.*$", r"^https://[a-z.]+$", r"^https://.+\.com$"]
)
def test_origin_pattern_matching_unrelated_origins_is_rejected(
    pattern: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    # as loose as "*" for the origins it matches, so it must fail fast
    monkeypatch.setenv("CORS_ALLOWED_ORIGIN_REGEX", pattern)
    with pytest.raises(ValidationError, match="also matches unrelated"):
        Settings()
