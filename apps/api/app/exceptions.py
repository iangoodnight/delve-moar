"""Custom exception classes and handlers for the application."""

from typing import Any

from fastapi import FastAPI, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.utils import is_body_allowed_for_status_code
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import settings
from app.deprecations import FRAMEWORK_ERROR_DETAIL, mark_deprecated
from app.schemas.errors import ErrorResponse


class AppError(Exception):
    """Base class for all application-level HTTP errors.

    Attributes:
        status: HTTP status code to return.
        developer_message: Detailed message for developers.
        user_message: User-friendly message for end users.
        error_code: Machine-readable error code (SCREAMING_SNAKE_CASE).
        more_info: The API's documentation, the same for every error.
        headers: Optional extra response headers (e.g. ``Retry-After``).

    Usage:
        raise AppError(
            status=400,
            developer_message="Invalid input: 'name' field is missing.",
            user_message="Please provide a name.",
            error_code="MISSING_FIELD",
        )
    """

    def __init__(
        self,
        *,
        status: int,
        developer_message: str,
        user_message: str,
        error_code: str,
        headers: dict[str, str] | None = None,
    ) -> None:
        """Initialize AppError with all required fields."""
        self.status = status
        self.developer_message = developer_message
        self.user_message = user_message
        self.error_code = error_code
        self.more_info = f"{settings.public_url}/docs"
        self.headers = headers
        super().__init__(developer_message)


def session_challenge() -> str:
    """Return the ``WWW-Authenticate`` challenge sent with every 401.

    RFC 9110 section 15.5.2 requires a 401 to carry at least one challenge.
    The API authenticates with a session cookie, which no registered scheme
    describes, so the challenge uses the ``Cookie`` scheme from
    draft-broyer-http-cookie-auth: where to sign in, and which cookie holds
    the session (ADR 0017).

    Returns:
        The challenge, naming the configured session cookie.
    """
    return (
        'Cookie realm="DelveMoar", form-action="/v1/auth/login", '
        f"cookie-name={settings.session_cookie_name}"
    )


def app_error_response(exc: AppError) -> JSONResponse:
    """Render an AppError in the ``ErrorResponse`` envelope.

    The exception handler uses it for an error a route raises. Middleware
    calls it directly, because it runs outside the exception handlers.

    Args:
        exc: The error to answer with.

    Returns:
        JSONResponse with the ErrorResponse schema and the AppError's status.
        A 401 also carries the session challenge in ``WWW-Authenticate``
        unless the error set its own.
    """
    headers = dict(exc.headers or {})
    if exc.status == status.HTTP_401_UNAUTHORIZED:
        headers.setdefault("WWW-Authenticate", session_challenge())
    return JSONResponse(
        status_code=exc.status,
        content=ErrorResponse(
            status=exc.status,
            developer_message=exc.developer_message,
            user_message=exc.user_message,
            error_code=exc.error_code,
            more_info=exc.more_info,
        ).model_dump(by_alias=True),
        headers=headers or None,
    )


async def _handle_app_error(_request: Request, exc: Exception) -> JSONResponse:
    """Convert AppError exceptions into standardized JSON responses.

    Args:
        request: The incoming HTTP request that triggered the error.
        exc: The exception instance -- must be an AppError.

    Returns:
        The error as ``app_error_response`` renders it.

    Raises:
        TypeError: If exc is not an AppError instance.
    """
    if not isinstance(exc, AppError):
        msg = f"Expected AppError, got {type(exc).__name__}"
        raise TypeError(msg)
    return app_error_response(exc)


async def _handle_validation_error(
    _request: Request, exc: Exception
) -> JSONResponse:
    """Convert RequestValidationError into a standardized JSON response.

    FastAPI raises RequestValidationError for invalid query params or request
    bodies. This handler normalizes it to the same ErrorResponse shape used
    everywhere else in the API.

    Args:
        request: The incoming HTTP request that triggered the error.
        exc: The exception instance -- must be a RequestValidationError.

    Returns:
        JSONResponse with status 422 and an ErrorResponse body.

    Raises:
        TypeError: If exc is not a RequestValidationError instance.
    """
    if not isinstance(exc, RequestValidationError):
        msg = f"Expected RequestValidationError, got {type(exc).__name__}"
        raise TypeError(msg)
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content=ErrorResponse(
            status=status.HTTP_422_UNPROCESSABLE_CONTENT,
            developer_message=str(exc.errors()),
            user_message="Invalid input data. Please check your request.",
            error_code="VALIDATION_ERROR",
            more_info=f"{settings.public_url}/docs",
        ).model_dump(by_alias=True),
    )


_FRAMEWORK_ERRORS: dict[int, tuple[str, str]] = {
    status.HTTP_404_NOT_FOUND: ("NOT_FOUND", "Not found."),
    status.HTTP_405_METHOD_NOT_ALLOWED: (
        "METHOD_NOT_ALLOWED",
        "That action is not supported here.",
    ),
}


async def _handle_http_exception(_request: Request, exc: Exception) -> Response:
    """Put framework-raised HTTP errors in the ``ErrorResponse`` envelope.

    Starlette raises these for an unknown route (404) or a wrong method
    (405), and its default body is ``{"detail": ...}``, a second error shape
    for clients to parse. The envelope replaces it, keeping the status and
    headers (``Allow`` on a 405). ``detail`` stays in the body alongside the
    envelope until its deprecation window ends (#484), and the deprecation
    headers say so.

    Args:
        request: The incoming HTTP request that triggered the error.
        exc: The exception instance -- must be a Starlette HTTPException.

    Returns:
        A JSON ``ErrorResponse`` (plus ``detail``), or an empty response for
        a status that cannot carry a body.

    Raises:
        TypeError: If exc is not a Starlette HTTPException instance.
    """
    if not isinstance(exc, StarletteHTTPException):
        msg = f"Expected HTTPException, got {type(exc).__name__}"
        raise TypeError(msg)
    if not is_body_allowed_for_status_code(exc.status_code):
        return Response(status_code=exc.status_code, headers=exc.headers)
    error_code, user_message = _FRAMEWORK_ERRORS.get(
        exc.status_code,
        (f"HTTP_{exc.status_code}", "The request could not be completed."),
    )
    content: dict[str, Any] = ErrorResponse(
        status=exc.status_code,
        developer_message=str(exc.detail),
        user_message=user_message,
        error_code=error_code,
        more_info=f"{settings.public_url}/docs",
    ).model_dump(by_alias=True)
    content["detail"] = exc.detail
    response = JSONResponse(
        status_code=exc.status_code, content=content, headers=exc.headers
    )
    mark_deprecated(response, FRAMEWORK_ERROR_DETAIL)
    return response


def register_exception_handlers(app: FastAPI) -> None:
    """Register all custom exception handlers with the FastAPI application.

    Args:
        app: The FastAPI application instance.
    """
    app.add_exception_handler(AppError, _handle_app_error)
    app.add_exception_handler(StarletteHTTPException, _handle_http_exception)
    app.add_exception_handler(RequestValidationError, _handle_validation_error)


def get_or_404[T](
    result: T | None,
    *,
    resource: str,
    identifier: str | int,
) -> T:
    """Return result or raise a 404 AppError if it is None.

    Args:
        result: The value to return if present.
        resource: Human-readable resource type, e.g. ``"monster"``.
        identifier: The slug or ID used to look up the resource.

    Returns:
        The unwrapped result.

    Raises:
        AppError: With status 404 if result is None.
    """
    if result is None:
        raise AppError(
            status=status.HTTP_404_NOT_FOUND,
            developer_message=(
                f"{resource} with identifier '{identifier}' not found."
            ),
            user_message=f"{resource.capitalize()} not found.",
            error_code="RESOURCE_NOT_FOUND",
        )
    return result
