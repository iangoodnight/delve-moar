"""HEAD, OPTIONS, and complete ``Allow`` headers for every route.

FastAPI routes answer only the methods they declare, and Starlette builds a
405's ``Allow`` from the first route whose path matches. That leaves three
gaps against RFC 9110: HEAD is a 405 on every GET route (section 9.1 says
all general-purpose servers MUST support it), a path served by several
routes lists only one route's methods in ``Allow`` (section 15.5.6 says it
MUST list them all), and OPTIONS has nothing to answer with. This
middleware closes all three for every route at once, so no route can opt
out by forgetting to.

It must sit inside the CORS middleware, which answers preflights first. A
preflight that reaches it anyway is passed through untouched.
"""

from starlette.routing import BaseRoute, Match
from starlette.types import ASGIApp, Message, Receive, Scope, Send

# PATCH routes take JSON Merge Patch only (RFC 5789 3.1, ADR 0017).
MERGE_PATCH = "application/merge-patch+json"


def _is_preflight(scope: Scope) -> bool:
    """Return True for a CORS preflight (OPTIONS with Origin and ACRM)."""
    names = {name.lower() for name, _ in scope.get("headers", [])}
    return b"origin" in names and b"access-control-request-method" in names


# Methods routes can declare; HEAD and OPTIONS are served by this middleware.
_ROUTABLE_METHODS = ("DELETE", "GET", "PATCH", "POST", "PUT")


def allowed_methods(routes: list[BaseRoute], scope: Scope) -> list[str]:
    """Return every method the target resource supports, sorted.

    Asks each route whether it fully matches the request path for each
    method, through the public ``BaseRoute.matches`` contract. That holds
    for routes nested in included routers too, which FastAPI keeps as
    wrapper routes rather than flattening. HEAD is added wherever GET is
    allowed, and OPTIONS everywhere, since this middleware answers both.

    Args:
        routes: The application's route table.
        scope: The request scope; only its path is used.

    Returns:
        The sorted method names, or an empty list for an unknown path.
    """
    methods = {
        method
        for method in _ROUTABLE_METHODS
        if any(
            route.matches({**scope, "method": method})[0] == Match.FULL
            for route in routes
        )
    }
    if not methods:
        return []
    if "GET" in methods:
        methods.add("HEAD")
    methods.add("OPTIONS")
    return sorted(methods)


class MethodSemanticsMiddleware:
    """Serve HEAD from GET, answer OPTIONS, and complete every 405's Allow."""

    def __init__(self, app: ASGIApp, routes: list[BaseRoute]) -> None:
        """Wrap ``app``; ``routes`` is the live table, read per request."""
        self.app = app
        self.routes = routes

    async def __call__(
        self, scope: Scope, receive: Receive, send: Send
    ) -> None:
        """Apply the method rules to one HTTP request."""
        if scope["type"] != "http" or (
            scope["method"] == "OPTIONS" and _is_preflight(scope)
        ):
            await self.app(scope, receive, send)
            return

        if scope["method"] == "OPTIONS":
            allowed = allowed_methods(self.routes, scope)
            if allowed:
                await _send_options(send, allowed)
                return
            # unknown path: let the router answer its usual 404
        elif scope["method"] == "HEAD":
            scope = {**scope, "method": "GET"}
            send = _without_body(send)

        await self.app(scope, receive, self._complete_allow(scope, send))

    def _complete_allow(self, scope: Scope, send: Send) -> Send:
        """Rewrite a 405's ``Allow`` to list every method on the path."""

        async def wrapped(message: Message) -> None:
            if (
                message["type"] == "http.response.start"
                and message["status"] == 405
            ):
                allow = ", ".join(allowed_methods(self.routes, scope))
                headers = [
                    (name, value)
                    for name, value in message.get("headers", [])
                    if name.lower() != b"allow"
                ]
                headers.append((b"allow", allow.encode("latin-1")))
                message = {**message, "headers": headers}
            await send(message)

        return wrapped


async def _send_options(send: Send, allowed: list[str]) -> None:
    """Answer a plain OPTIONS: 204 with Allow, and Accept-Patch for PATCH."""
    headers = [(b"allow", ", ".join(allowed).encode("latin-1"))]
    if "PATCH" in allowed:
        headers.append((b"accept-patch", MERGE_PATCH.encode("latin-1")))
    await send(
        {"type": "http.response.start", "status": 204, "headers": headers}
    )
    await send({"type": "http.response.body", "body": b""})


def _without_body(send: Send) -> Send:
    """Drop the content of a GET response so it can answer a HEAD.

    Headers, ``Content-Length`` included, pass through unchanged, so a HEAD
    reports exactly what the GET would send (RFC 9110 9.3.2).
    """

    async def wrapped(message: Message) -> None:
        if message["type"] == "http.response.body":
            message = {
                "type": "http.response.body",
                "body": b"",
                "more_body": message.get("more_body", False),
            }
        await send(message)

    return wrapped
