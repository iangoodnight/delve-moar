"""A limit on the size of every request body (ADR 0019).

FastAPI reads a whole request body into memory and parses it before it runs
the route's dependencies, the session and CSRF checks among them. Neither it,
Starlette, nor uvicorn sets a limit, so without one anyone could have the API
hold and parse a body of any size.

This middleware reads each body before the app does and answers 413 to one
over the limit (RFC 9110 15.5.14). It covers every route, so none can opt out
by forgetting to. A declared ``Content-Length`` over the limit is refused
unread; any other body is counted as it arrives, because a chunked request
declares no length (RFC 9112 7.1).

It must be the innermost middleware, so a refusal leaves through all the
others with the headers they add. Without the CORS ones, a browser would not
let the web app read the error.
"""

from starlette import status
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.exceptions import AppError, app_error_response

# 64 KiB (ADR 0019). For scale, the largest SRD record is 9 KB.
MAX_REQUEST_BODY_BYTES = 64 * 1024


def _declared_length(scope: Scope) -> int:
    """Return the request's ``Content-Length``, or 0 without a usable one.

    A malformed length is not an error here: uvicorn answers one with a 400
    before the app runs, and the count covers any server that does not.
    """
    try:
        return int(Headers(scope=scope).get("content-length", "0"))
    except ValueError:
        return 0


async def _read_body(receive: Receive) -> Message | None:
    """Read the request body whole, or stop once it passes the limit.

    Args:
        receive: The server's ``receive``.

    Returns:
        One ``http.request`` message with the whole body, or the
        ``http.disconnect`` of a client that left before the end. None for a
        body over the limit, with the rest of it unread.
    """
    body = bytearray()
    more_body = True
    while more_body:
        message = await receive()
        if message["type"] != "http.request":
            return message
        body += message.get("body", b"")
        if len(body) > MAX_REQUEST_BODY_BYTES:
            return None
        more_body = message.get("more_body", False)
    return {"type": "http.request", "body": bytes(body), "more_body": False}


def _starting_with(message: Message, receive: Receive) -> Receive:
    """Return a ``receive`` that gives ``message``, then the server's own."""
    unread = [message]

    async def wrapped() -> Message:
        return unread.pop() if unread else await receive()

    return wrapped


def _content_too_large() -> AppError:
    return AppError(
        status=status.HTTP_413_CONTENT_TOO_LARGE,
        developer_message=(
            f"The request body is over the {MAX_REQUEST_BODY_BYTES} byte limit."
        ),
        user_message=(
            "That is too much to send at once. Please shorten it and try again."
        ),
        error_code="CONTENT_TOO_LARGE",
    )


class BodyLimitMiddleware:
    """Refuse a request body over the limit with a 413."""

    def __init__(self, app: ASGIApp) -> None:
        """Wrap ``app``."""
        self.app = app

    async def __call__(
        self, scope: Scope, receive: Receive, send: Send
    ) -> None:
        """Read one HTTP request's body, then pass it on or refuse it."""
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        body = None
        if _declared_length(scope) <= MAX_REQUEST_BODY_BYTES:
            body = await _read_body(receive)
        if body is None:
            refusal = app_error_response(_content_too_large())
            await refusal(scope, receive, send)
            return
        await self.app(scope, _starting_with(body, receive), send)
