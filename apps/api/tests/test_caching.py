"""ETags, conditional GETs, and caching headers (RFC 9110 8.8, 13, 15.4.5).

The middleware covers every /v1 route, so these tests use a few routes of
each kind (a public list, a private detail, an account route, an error)
rather than one per endpoint.
"""

import re

import pytest
from fastapi import status
from httpx import AsyncClient

from app.caching import entity_tag, if_none_match_holds
from app.config import settings

ALLOWED_ORIGIN = "http://localhost:5173"
STRONG_TAG = re.compile(r'^"[0-9a-f]{32}"$')


def _csrf(client: AsyncClient) -> dict[str, str]:
    return {"X-CSRF-Token": client.cookies[settings.csrf_cookie_name]}


async def _signup(client: AsyncClient, username: str) -> None:
    resp = await client.post(
        "/v1/auth/signup",
        json={
            "username": username,
            "email": f"{username}@example.com",
            "password": "supersecret",
        },
    )
    assert resp.status_code == status.HTTP_201_CREATED


async def _book(client: AsyncClient, username: str) -> str:
    await _signup(client, username)
    resp = await client.post(
        "/v1/books", json={"name": "Cached"}, headers=_csrf(client)
    )
    return f"/v1/books/{resp.json()['id']}"


# ── unit ─────────────────────────────────────────────────────────────────────


def test_entity_tag_is_strong_and_tracks_the_bytes() -> None:
    assert STRONG_TAG.match(entity_tag(b"{}"))
    assert entity_tag(b"{}") == entity_tag(b"{}")
    assert entity_tag(b"{}") != entity_tag(b"{ }")


@pytest.mark.parametrize(
    ("field_value", "holds"),
    [
        ('"abc"', False),
        ('W/"abc"', False),
        ('"other", "abc"', False),
        ("*", False),
        ('"other"', True),
        ('W/"other"', True),
    ],
)
def test_if_none_match_uses_weak_comparison(
    field_value: str,
    holds: bool,  # noqa: FBT001
) -> None:
    assert if_none_match_holds(field_value, '"abc"') is holds


# ── GET ──────────────────────────────────────────────────────────────────────


async def test_get_sends_validators_and_caching_headers(
    db_client: AsyncClient,
) -> None:
    resp = await db_client.get("/v1/monsters")
    assert resp.status_code == status.HTTP_200_OK
    assert STRONG_TAG.match(resp.headers["etag"])
    assert resp.headers["cache-control"] == "private, no-cache"
    assert "Cookie" in resp.headers["vary"]
    again = await db_client.get("/v1/monsters")
    assert again.headers["etag"] == resp.headers["etag"]


async def test_matching_if_none_match_is_304(db_client: AsyncClient) -> None:
    url = await _book(db_client, "revalidator")
    first = await db_client.get(url)
    tag = first.headers["etag"]
    for condition in (tag, f"W/{tag}", "*", f'"nope", {tag}'):
        resp = await db_client.get(url, headers={"If-None-Match": condition})
        assert resp.status_code == status.HTTP_304_NOT_MODIFIED, condition
        assert resp.content == b""
        # the 304 carries what the 200 would have (RFC 9110 15.4.5)
        assert resp.headers["etag"] == tag
        assert resp.headers["cache-control"] == "private, no-cache"
        assert "Cookie" in resp.headers["vary"]
        assert "content-type" not in resp.headers


async def test_head_carries_the_get_validators(
    db_client: AsyncClient,
) -> None:
    # HEAD is served from GET outside this middleware, so it sees the body
    get = await db_client.get("/v1/monsters")
    head = await db_client.head("/v1/monsters")
    assert head.status_code == status.HTTP_200_OK
    assert head.content == b""
    assert head.headers["etag"] == get.headers["etag"]
    conditional = await db_client.head(
        "/v1/monsters", headers={"If-None-Match": get.headers["etag"]}
    )
    assert conditional.status_code == status.HTTP_304_NOT_MODIFIED


async def test_stale_if_none_match_gets_the_full_response(
    db_client: AsyncClient,
) -> None:
    url = await _book(db_client, "stale")
    tag = (await db_client.get(url)).headers["etag"]
    await db_client.patch(
        url, json={"name": "Renamed"}, headers=_csrf(db_client)
    )
    resp = await db_client.get(url, headers={"If-None-Match": tag})
    assert resp.status_code == status.HTTP_200_OK
    assert resp.headers["etag"] != tag
    assert resp.json()["name"] == "Renamed"


async def test_if_none_match_is_ignored_on_errors(
    db_client: AsyncClient,
) -> None:
    # without a session the GET is a 401, so the precondition is ignored
    resp = await db_client.get("/v1/books", headers={"If-None-Match": "*"})
    assert resp.status_code == status.HTTP_401_UNAUTHORIZED
    assert "etag" not in resp.headers
    assert resp.headers["cache-control"] == "private, no-cache"
    assert "Cookie" in resp.headers["vary"]


async def test_account_and_auth_routes_are_no_store(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "private")
    for url in ("/v1/auth/me", "/v1/account/export"):
        resp = await db_client.get(url)
        assert resp.status_code == status.HTTP_200_OK, url
        assert resp.headers["cache-control"] == "no-store", url
        assert STRONG_TAG.match(resp.headers["etag"]), url


async def test_writes_get_caching_headers_but_no_etag(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "writer")
    resp = await db_client.post(
        "/v1/books", json={"name": "New"}, headers=_csrf(db_client)
    )
    assert resp.status_code == status.HTTP_201_CREATED
    assert "etag" not in resp.headers
    assert resp.headers["cache-control"] == "private, no-cache"


async def test_outside_v1_is_untouched(client: AsyncClient) -> None:
    resp = await client.get("/health")
    assert "etag" not in resp.headers
    assert "cache-control" not in resp.headers


async def test_vary_merges_with_cors(db_client: AsyncClient) -> None:
    resp = await db_client.get(
        "/v1/monsters/nope", headers={"Origin": ALLOWED_ORIGIN}
    )
    vary = {item.strip() for item in resp.headers["vary"].split(",")}
    assert {"Cookie", "Origin"} <= vary


async def test_cors_exposes_validators(db_client: AsyncClient) -> None:
    resp = await db_client.get(
        "/v1/monsters/nope", headers={"Origin": ALLOWED_ORIGIN}
    )
    exposed = resp.headers["access-control-expose-headers"].lower()
    assert "etag" in exposed
    assert "location" in exposed
