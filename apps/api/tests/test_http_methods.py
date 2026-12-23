"""HEAD, OPTIONS, and Allow behavior (RFC 9110 9.1, 9.3.2, 9.3.7, 15.5.6).

The middleware applies to every route, so besides the targeted cases these
tests walk the route table: a route added later is held to the same rules
without anyone remembering to test it.
"""

import re
import uuid

import pytest
from fastapi import status
from httpx import AsyncClient

from app.main import app
from app.merge_patch import MERGE_PATCH

ALLOWED_ORIGIN = "http://localhost:5173"
_PARAM = re.compile(r"\{([^}]+)\}")


def _concrete(path: str) -> str:
    """Fill a route template with placeholder values that match its params."""

    def fill(match: re.Match[str]) -> str:
        name = match.group(1)
        return str(uuid.uuid4()) if name.endswith("_id") else "placeholder"

    return _PARAM.sub(fill, path)


def _methods_by_path() -> dict[str, set[str]]:
    """Map every documented path template to its declared methods."""
    return {
        path: {method.upper() for method in operations}
        for path, operations in app.openapi()["paths"].items()
    }


def _expected_allow(methods: set[str]) -> str:
    full = set(methods) | {"OPTIONS"}
    if "GET" in full:
        full.add("HEAD")
    return ", ".join(sorted(full))


# ── HEAD ─────────────────────────────────────────────────────────────────────


async def test_head_matches_get_without_content(client: AsyncClient) -> None:
    get = await client.get("/health")
    head = await client.head("/health")
    assert head.status_code == status.HTTP_200_OK
    assert head.content == b""
    assert head.headers["content-length"] == get.headers["content-length"]
    assert head.headers["content-type"] == get.headers["content-type"]


async def test_head_on_a_collection(db_client: AsyncClient) -> None:
    get = await db_client.get("/v1/monsters")
    head = await db_client.head("/v1/monsters")
    assert head.status_code == get.status_code == status.HTTP_200_OK
    assert head.content == b""
    assert head.headers["content-length"] == get.headers["content-length"]


async def test_head_keeps_the_get_status(db_client: AsyncClient) -> None:
    # an unauthenticated GET is a 401, and so is the HEAD
    head = await db_client.head("/v1/books")
    assert head.status_code == status.HTTP_401_UNAUTHORIZED
    assert head.content == b""


async def test_head_where_get_is_not_allowed(client: AsyncClient) -> None:
    resp = await client.head("/v1/auth/login")
    assert resp.status_code == status.HTTP_405_METHOD_NOT_ALLOWED
    assert resp.headers["allow"] == "OPTIONS, POST"


# ── Allow on 405 ─────────────────────────────────────────────────────────────


async def test_405_lists_every_method_on_the_path(client: AsyncClient) -> None:
    resp = await client.put(f"/v1/books/{uuid.uuid4()}")
    assert resp.status_code == status.HTTP_405_METHOD_NOT_ALLOWED
    assert resp.headers["allow"] == "DELETE, GET, HEAD, OPTIONS, PATCH"


async def test_405_allow_on_a_link_route(client: AsyncClient) -> None:
    resp = await client.post(
        f"/v1/campaigns/{uuid.uuid4()}/books/{uuid.uuid4()}"
    )
    assert resp.status_code == status.HTTP_405_METHOD_NOT_ALLOWED
    assert resp.headers["allow"] == "DELETE, GET, HEAD, OPTIONS, PUT"


# ── OPTIONS ──────────────────────────────────────────────────────────────────


async def test_options_on_a_patchable_resource(client: AsyncClient) -> None:
    resp = await client.options(f"/v1/books/{uuid.uuid4()}")
    assert resp.status_code == status.HTTP_204_NO_CONTENT
    assert resp.content == b""
    assert resp.headers["allow"] == "DELETE, GET, HEAD, OPTIONS, PATCH"
    assert resp.headers["accept-patch"] == MERGE_PATCH


async def test_options_without_patch(client: AsyncClient) -> None:
    resp = await client.options("/v1/monsters")
    assert resp.status_code == status.HTTP_204_NO_CONTENT
    assert resp.headers["allow"] == "GET, HEAD, OPTIONS"
    assert "accept-patch" not in resp.headers


async def test_options_on_an_unknown_path_is_404(client: AsyncClient) -> None:
    resp = await client.options("/v1/nope")
    assert resp.status_code == status.HTTP_404_NOT_FOUND


async def test_preflight_still_goes_to_cors(client: AsyncClient) -> None:
    resp = await client.options(
        f"/v1/books/{uuid.uuid4()}",
        headers={
            "Origin": ALLOWED_ORIGIN,
            "Access-Control-Request-Method": "PATCH",
        },
    )
    assert resp.status_code == status.HTTP_200_OK
    assert resp.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert "accept-patch" not in resp.headers


# ── every route ──────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("path", "methods"), sorted(_methods_by_path().items())
)
async def test_every_route_answers_options_with_its_methods(
    client: AsyncClient, path: str, methods: set[str]
) -> None:
    resp = await client.options(_concrete(path))
    assert resp.status_code == status.HTTP_204_NO_CONTENT, path
    assert resp.headers["allow"] == _expected_allow(methods), path


@pytest.mark.parametrize(
    ("path", "methods"),
    sorted(
        (path, methods)
        for path, methods in _methods_by_path().items()
        if "GET" not in methods
    ),
)
async def test_every_get_less_route_lists_its_methods_on_405(
    client: AsyncClient, path: str, methods: set[str]
) -> None:
    resp = await client.get(_concrete(path))
    assert resp.status_code == status.HTTP_405_METHOD_NOT_ALLOWED, path
    assert resp.headers["allow"] == _expected_allow(methods), path
