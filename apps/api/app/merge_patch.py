"""JSON Merge Patch for PATCH routes (RFC 5789, RFC 7396, ADR 0017).

Every PATCH route takes ``application/merge-patch+json``. FastAPI already
parses any ``+json`` body as JSON, so what this module adds is the media
type check: content in any other type is a 415 that names the accepted type
in ``Accept-Patch`` (RFC 5789 section 2.2), rather than the 422 body
validation would otherwise give it.

The ``null`` rule lives in the schemas: a nullable field cleared by
``null``, a required field typed optional-but-not-nullable so ``null`` is a
422 (see ``app.schemas.base.reject_null``).
"""

from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import Request, Response, status

from app.config import settings
from app.deprecations import Deprecation, mark_deprecated
from app.exceptions import AppError
from app.schemas.errors import ErrorResponse

MERGE_PATCH = "application/merge-patch+json"
JSON = "application/json"


def _media_type(request: Request) -> str:
    """Return the request's media type, lowercased, without parameters."""
    content_type = request.headers.get("content-type", "")
    return content_type.split(";", 1)[0].strip().lower()


def require_merge_patch(
    *, deprecated_json: Deprecation | None = None
) -> Callable[[Request, Response], Awaitable[None]]:
    """Build a dependency that rejects PATCH content in any other type.

    Args:
        deprecated_json: For a shipped route whose plain-JSON form is
            deprecated but still served: also accept ``application/json``,
            and mark a response to it with this deprecation.

    Returns:
        A FastAPI dependency that raises a 415 for an unaccepted type.
    """
    accepted = {MERGE_PATCH} if deprecated_json is None else {MERGE_PATCH, JSON}

    async def dependency(request: Request, response: Response) -> None:
        media_type = _media_type(request)
        if media_type not in accepted:
            raise AppError(
                status=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                developer_message=(
                    f"PATCH content must be {MERGE_PATCH}, "
                    f"not '{media_type or 'none'}'."
                ),
                user_message="The update was sent in an unsupported format.",
                error_code="UNSUPPORTED_MEDIA_TYPE",
                more_info=f"{settings.public_url}/docs",
                headers={"Accept-Patch": MERGE_PATCH},
            )
        if media_type == JSON and deprecated_json is not None:
            mark_deprecated(response, deprecated_json)

    return dependency


# OpenAPI docs for the 415 every merge-patch route can answer.
UNSUPPORTED_PATCH_RESPONSE: dict[int | str, dict[str, Any]] = {
    status.HTTP_415_UNSUPPORTED_MEDIA_TYPE: {
        "model": ErrorResponse,
        "description": f"Content is not {MERGE_PATCH}",
        "headers": {
            "Accept-Patch": {
                "description": "The patch media type this route takes.",
                "schema": {"type": "string"},
            },
        },
    },
}


def json_alias_request_body(schema_name: str) -> dict[str, Any]:
    """``openapi_extra`` adding a deprecated ``application/json`` body.

    Args:
        schema_name: The component schema the body uses.

    Returns:
        An ``openapi_extra`` dict merged into the operation.
    """
    return {
        "requestBody": {
            "content": {
                JSON: {
                    "schema": {"$ref": f"#/components/schemas/{schema_name}"}
                },
            },
        },
    }
