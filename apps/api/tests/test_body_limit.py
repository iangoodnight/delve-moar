"""The request body limit (ADR 0019, RFC 9110 15.5.14).

The unit tests drive the middleware around a small app that echoes its
body. The rest send requests to the real app, and one walks the route table,
so a route added later is held to the limit without anyone remembering to
test it.
"""

import re
import uuid
from collections.abc import AsyncGenerator, AsyncIterator

import pytest
from fastapi import status
from httpx import ASGITransport, AsyncClient
from starlette.types import Message, Receive, Scope, Send

from app.body_limit import MAX_REQUEST_BODY_BYTES, BodyLimitMiddleware
from app.main import app

ALLOWED_ORIGIN = "http://localhost:5173"
CHUNK = b"a" * 1024
JSON = {"Content-Type": "application/json"}
_PARAM = re.compile(r"\{([^}]+)\}")


async def _echo(_scope: Scope, receive: Receive, send: Send) -> None:
    """Answer 200 with the request body, read until it ends."""
    body = b""
    more_body = True
    while more_body:
        message = await receive()
        body += message["body"]
        more_body = message["more_body"]
    await send(
        {
            "type": "http.response.start",
            "status": status.HTTP_200_OK,
            "headers": [],
        }
    )
    await send({"type": "http.response.body", "body": body})


@pytest.fixture
async def echo() -> AsyncGenerator[AsyncClient, None]:
    """HTTP client for the middleware around an app that echoes its body."""
    async with AsyncClient(
        transport=ASGITransport(app=BodyLimitMiddleware(_echo)),
        base_url="http://test",
    ) as ac:
        yield ac


class _Chunks:
    """A streamed body, which httpx sends with no ``Content-Length``.

    Attributes:
        sent: How many chunks have been read from it.
    """

    def __init__(self, count: int) -> None:
        self.count = count
        self.sent = 0

    async def __aiter__(self) -> AsyncIterator[bytes]:
        while self.sent < self.count:
            self.sent += 1
            yield CHUNK


def _scope(headers: list[tuple[bytes, bytes]] | None = None) -> Scope:
    return {
        "type": "http",
        "method": "POST",
        "path": "/",
        "headers": headers or [],
    }


def _server(*messages: Message) -> Receive:
    """Build a server's ``receive`` that gives ``messages`` in order."""
    unread = iter(messages)

    async def receive() -> Message:
        return next(unread)

    return receive


async def _never_read() -> Message:
    pytest.fail("nothing should be read")


async def _never_send(message: Message) -> None:
    pytest.fail(f"nothing should be sent, got {message}")


# ── unit ─────────────────────────────────────────────────────────────────────


async def test_body_at_the_limit_passes(echo: AsyncClient) -> None:
    body = b"a" * MAX_REQUEST_BODY_BYTES
    response = await echo.post("/", content=body)
    assert response.status_code == status.HTTP_200_OK
    assert response.content == body


async def test_body_one_byte_over_is_refused(echo: AsyncClient) -> None:
    body = b"a" * (MAX_REQUEST_BODY_BYTES + 1)
    response = await echo.post("/", content=body)
    assert response.status_code == status.HTTP_413_CONTENT_TOO_LARGE


async def test_no_body_passes(echo: AsyncClient) -> None:
    response = await echo.get("/")
    assert response.status_code == status.HTTP_200_OK
    assert response.content == b""


async def test_streamed_body_at_the_limit_arrives_whole(
    echo: AsyncClient,
) -> None:
    chunks = _Chunks(MAX_REQUEST_BODY_BYTES // len(CHUNK))
    response = await echo.post("/", content=chunks)
    assert "content-length" not in response.request.headers
    assert response.status_code == status.HTTP_200_OK
    assert len(response.content) == MAX_REQUEST_BODY_BYTES


async def test_streamed_body_is_refused_once_it_passes_the_limit(
    echo: AsyncClient,
) -> None:
    # no length is declared, so only counting can catch it; the count stops
    # at the first chunk over the limit rather than taking in the rest
    fits = MAX_REQUEST_BODY_BYTES // len(CHUNK)
    chunks = _Chunks(fits * 100)
    response = await echo.post("/", content=chunks)
    assert response.status_code == status.HTTP_413_CONTENT_TOO_LARGE
    assert chunks.sent == fits + 1


async def test_declared_length_over_the_limit_is_refused_unread() -> None:
    length = str(MAX_REQUEST_BODY_BYTES + 1).encode()
    scope = _scope([(b"content-length", length)])
    sent: list[Message] = []

    async def send(message: Message) -> None:
        sent.append(message)

    await BodyLimitMiddleware(_echo)(scope, _never_read, send)
    assert sent[0]["status"] == status.HTTP_413_CONTENT_TOO_LARGE


@pytest.mark.parametrize("length", ["abc", "-1", "9" * 5000])
async def test_unusable_content_length_leaves_it_to_the_count(
    echo: AsyncClient, length: str
) -> None:
    # uvicorn answers these with a 400 of its own; another server might not
    headers = {"Content-Length": length}
    small = await echo.post("/", content=CHUNK, headers=headers)
    assert small.status_code == status.HTTP_200_OK
    large = await echo.post(
        "/", content=CHUNK * MAX_REQUEST_BODY_BYTES, headers=headers
    )
    assert large.status_code == status.HTTP_413_CONTENT_TOO_LARGE


async def test_client_that_leaves_mid_body_is_reported() -> None:
    server = _server(
        {"type": "http.request", "body": CHUNK, "more_body": True},
        {"type": "http.disconnect"},
    )
    heard: list[Message] = []

    async def listener(_scope: Scope, receive: Receive, _send: Send) -> None:
        heard.append(await receive())

    await BodyLimitMiddleware(listener)(_scope(), server, _never_send)
    assert heard == [{"type": "http.disconnect"}]


async def test_server_messages_after_the_body_still_arrive() -> None:
    # a response that takes a while listens for the client leaving
    server = _server(
        {"type": "http.request", "body": CHUNK, "more_body": False},
        {"type": "http.disconnect"},
    )
    heard: list[Message] = []

    async def listener(_scope: Scope, receive: Receive, _send: Send) -> None:
        heard.extend([await receive(), await receive()])

    await BodyLimitMiddleware(listener)(_scope(), server, _never_send)
    assert [message["type"] for message in heard] == [
        "http.request",
        "http.disconnect",
    ]


async def test_other_scopes_pass_through() -> None:
    passed: list[object] = []

    async def inner(scope: Scope, receive: Receive, send: Send) -> None:
        passed.extend([scope, receive, send])

    scope: Scope = {"type": "lifespan"}
    await BodyLimitMiddleware(inner)(scope, _never_read, _never_send)
    assert passed == [scope, _never_read, _never_send]


# ── the real app ─────────────────────────────────────────────────────────────


async def test_refusal_is_the_error_envelope(client: AsyncClient) -> None:
    # signed out: the refusal comes before any session check
    body = b"a" * (MAX_REQUEST_BODY_BYTES + 1)
    response = await client.post("/v1/books", content=body, headers=JSON)
    assert response.status_code == status.HTTP_413_CONTENT_TOO_LARGE
    error = response.json()
    assert error["status"] == status.HTTP_413_CONTENT_TOO_LARGE
    assert error["errorCode"] == "CONTENT_TOO_LARGE"
    assert str(MAX_REQUEST_BODY_BYTES) in error["developerMessage"]
    assert error["userMessage"]
    assert error["moreInfo"].endswith("/docs")
    # the limit is permanent, so there is no time to try again after
    assert "retry-after" not in response.headers


async def test_refusal_carries_the_other_middlewares_headers(
    client: AsyncClient,
) -> None:
    # without the CORS headers, a browser would hide the 413 from the web app
    body = b"a" * (MAX_REQUEST_BODY_BYTES + 1)
    response = await client.post(
        "/v1/books",
        content=body,
        headers={**JSON, "Origin": ALLOWED_ORIGIN},
    )
    assert response.status_code == status.HTTP_413_CONTENT_TOO_LARGE
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert response.headers["cache-control"] == "private, no-cache"
    assert "Cookie" in response.headers["vary"]
    assert response.headers["x-robots-tag"] == "noindex, nofollow"


def _concrete(path: str) -> str:
    """Fill a route template with placeholder values that match its params."""

    def fill(match: re.Match[str]) -> str:
        name = match.group(1)
        return str(uuid.uuid4()) if name.endswith("_id") else "placeholder"

    return _PARAM.sub(fill, path)


async def test_every_route_has_the_limit(client: AsyncClient) -> None:
    body = b"a" * (MAX_REQUEST_BODY_BYTES + 1)
    operations = [
        (method.upper(), _concrete(path))
        for path, methods in app.openapi()["paths"].items()
        for method in methods
    ]
    assert operations
    for method, url in operations:
        response = await client.request(method, url, content=body)
        assert response.status_code == status.HTTP_413_CONTENT_TOO_LARGE, (
            method,
            url,
        )
