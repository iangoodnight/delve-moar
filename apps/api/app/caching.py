"""Validators and caching headers for every ``/v1`` response (ADR 0017).

- Every 200 to a GET gets a strong ``ETag`` hashed from the bytes of its
  body (RFC 9110 8.8.3), and ``If-None-Match`` is answered with a 304 when
  it matches (13.1.2, 15.4.5).
- Every response gets ``Cache-Control``: ``no-store`` for the account and
  auth routes, ``private, no-cache`` elsewhere. Caches protect requests with
  ``Authorization`` from shared reuse (RFC 9111 3.5) but not requests with
  a session cookie, and a 200 without explicit freshness is heuristically
  cacheable (RFC 9111 4.2.2), so without this a shared cache could serve one
  user's response to another.
- Every response gets ``Vary: Cookie``, since the session can change what it
  contains (RFC 9110 12.5.5), merged with any ``Vary`` already set.

The middleware must sit inside the one that serves HEAD from GET, so it
always sees the full GET body it hashes. A HEAD that reaches it directly
gets the caching headers but no ``ETag``.
"""

import hashlib

from starlette import status
from starlette.types import ASGIApp, Message, Receive, Scope, Send

V1_PREFIX = "/v1"
NO_STORE_PREFIXES = ("/v1/auth", "/v1/account")
PRIVATE = "private, no-cache"
NO_STORE = "no-store"

# Representation metadata a 304 leaves out (RFC 9110 15.4.5).
_NOT_IN_304 = {b"content-type", b"content-length", b"content-encoding"}


def _under(path: str, prefix: str) -> bool:
    return path == prefix or path.startswith(f"{prefix}/")


def cache_control_for(path: str) -> str:
    """Return the default ``Cache-Control`` for a ``/v1`` path."""
    if any(_under(path, prefix) for prefix in NO_STORE_PREFIXES):
        return NO_STORE
    return PRIVATE


def entity_tag(body: bytes) -> str:
    """Return a strong entity tag for a representation's bytes.

    A hash of the exact bytes, so it changes whenever the body does, which
    is what makes it a strong validator (RFC 9110 8.8.1).

    Args:
        body: The response content.

    Returns:
        The quoted entity tag, e.g. ``"3f2a..."``.
    """
    return f'"{hashlib.sha256(body).hexdigest()[:32]}"'


def _opaque(tag: str) -> str:
    """Strip a weak prefix, for the weak comparison (RFC 9110 8.8.3.2)."""
    tag = tag.strip()
    return tag.removeprefix("W/")


def if_none_match_holds(field_value: str, current: str) -> bool:
    """Evaluate ``If-None-Match`` against the current entity tag.

    The condition is false, so a GET answers 304, when the field is ``*``
    or any listed tag weakly matches the current one (RFC 9110 13.1.2).

    Args:
        field_value: The raw ``If-None-Match`` value.
        current: The current representation's entity tag.

    Returns:
        True when the condition holds (send the full response).
    """
    if field_value.strip() == "*":
        return False
    wanted = _opaque(current)
    return all(_opaque(tag) != wanted for tag in field_value.split(","))


def _header(headers: list[tuple[bytes, bytes]], name: bytes) -> str | None:
    for key, value in headers:
        if key.lower() == name:
            return value.decode("latin-1")
    return None


def _with_caching_headers(
    headers: list[tuple[bytes, bytes]], path: str
) -> list[tuple[bytes, bytes]]:
    """Add the default ``Cache-Control`` and merge ``Cookie`` into ``Vary``."""
    result = [(k, v) for k, v in headers if k.lower() != b"vary"]
    if _header(headers, b"cache-control") is None:
        result.append((b"cache-control", cache_control_for(path).encode()))
    vary = [
        item.strip()
        for key, value in headers
        if key.lower() == b"vary"
        for item in value.decode("latin-1").split(",")
        if item.strip()
    ]
    if not any(item.lower() == "cookie" for item in vary):
        vary.append("Cookie")
    result.append((b"vary", ", ".join(vary).encode("latin-1")))
    return result


class ValidatorMiddleware:
    """Add ETags, answer conditional GETs, and set caching headers."""

    def __init__(self, app: ASGIApp) -> None:
        """Wrap ``app``."""
        self.app = app

    async def __call__(
        self, scope: Scope, receive: Receive, send: Send
    ) -> None:
        """Apply the caching rules to one ``/v1`` HTTP request."""
        if scope["type"] != "http" or not _under(scope["path"], V1_PREFIX):
            await self.app(scope, receive, send)
            return
        if scope["method"] != "GET":
            await self.app(scope, receive, self._headers_only(scope, send))
            return
        await self._get(scope, receive, send)

    def _headers_only(self, scope: Scope, send: Send) -> Send:
        async def wrapped(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = _with_caching_headers(
                    list(message.get("headers", [])), scope["path"]
                )
                message = {**message, "headers": headers}
            await send(message)

        return wrapped

    async def _get(self, scope: Scope, receive: Receive, send: Send) -> None:
        """Buffer a GET response so its body can be hashed into an ETag."""
        start: Message | None = None
        chunks: list[bytes] = []

        async def capture(message: Message) -> None:
            nonlocal start
            if message["type"] == "http.response.start":
                start = message
            elif message["type"] == "http.response.body":
                chunks.append(message.get("body", b""))

        await self.app(scope, receive, capture)
        if start is None:
            return
        body = b"".join(chunks)
        status_code = start["status"]
        headers = _with_caching_headers(
            list(start.get("headers", [])), scope["path"]
        )

        if status_code == status.HTTP_200_OK:
            tag = _header(headers, b"etag")
            if tag is None:
                tag = entity_tag(body)
                headers.append((b"etag", tag.encode("latin-1")))
            condition = _header(
                list(scope.get("headers", [])), b"if-none-match"
            )
            if condition is not None and not if_none_match_holds(
                condition, tag
            ):
                await send(
                    {
                        "type": "http.response.start",
                        "status": status.HTTP_304_NOT_MODIFIED,
                        "headers": [
                            (k, v)
                            for k, v in headers
                            if k.lower() not in _NOT_IN_304
                        ],
                    }
                )
                await send({"type": "http.response.body", "body": b""})
                return

        await send({**start, "headers": headers})
        await send({"type": "http.response.body", "body": body})
