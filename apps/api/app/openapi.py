"""Additions to the OpenAPI document FastAPI builds.

The API serves the OpenAPI 3.1 document FastAPI builds from the routes and
the Pydantic schemas, without translating it to another version (ADR 0020).
This module only documents what the routes and FastAPI leave out of it.
"""

from typing import Any

from app.body_limit import MAX_REQUEST_BODY_BYTES

_WWW_AUTHENTICATE_HEADER: dict[str, Any] = {
    "description": (
        "The session challenge: where to sign in and which cookie carries "
        "the session (RFC 9110 section 15.5.2)."
    ),
    "schema": {"type": "string"},
}

_BODY_LIMIT_RESPONSE: dict[str, Any] = {
    "description": f"Request body over {MAX_REQUEST_BODY_BYTES // 1024} KiB",
    "content": {
        "application/json": {
            "schema": {"$ref": "#/components/schemas/ErrorResponse"}
        }
    },
}


def document_401_challenge(schema: dict[str, Any]) -> dict[str, Any]:
    """Document ``WWW-Authenticate`` on every 401 response in the schema.

    The ``AppError`` handler adds the challenge to every 401 at runtime, so
    the schema should say so wherever a route documents a 401. Adding it
    here keeps routes from each repeating the header definition.

    Args:
        schema: An OpenAPI schema dict, modified in place.

    Returns:
        The same dict, with the header on each documented 401 response.
    """
    for operations in schema.get("paths", {}).values():
        for operation in operations.values():
            if not isinstance(operation, dict):
                continue
            response = operation.get("responses", {}).get("401")
            if response is not None:
                response.setdefault("headers", {})["WWW-Authenticate"] = dict(
                    _WWW_AUTHENTICATE_HEADER
                )
    return schema


def document_413_body_limit(schema: dict[str, Any]) -> dict[str, Any]:
    """Document the body limit's 413 on every operation that takes a body.

    ``BodyLimitMiddleware`` answers it before any route runs, so no route
    declares it. The limit covers the other operations too, but a client
    following the schema sends those no body to refuse.

    Args:
        schema: An OpenAPI schema dict, modified in place.

    Returns:
        The same dict, with a 413 on each operation with a request body
        that does not already document one.
    """
    for operations in schema.get("paths", {}).values():
        for operation in operations.values():
            if isinstance(operation, dict) and "requestBody" in operation:
                operation.setdefault("responses", {}).setdefault(
                    "413", dict(_BODY_LIMIT_RESPONSE)
                )
    return schema


def document_validation_context(schema: dict[str, Any]) -> dict[str, Any]:
    """Document that a validation error's ``ctx`` holds values.

    FastAPI describes ``ctx`` as ``{"type": "object"}``, an object with any
    keys, and generators read that as an object with none. Pydantic fills
    it with the failed rule's values, such as a ``min_length`` or the
    ``error`` a validator raised, so the schema names the values as
    additional properties.

    Args:
        schema: An OpenAPI schema dict, modified in place.

    Returns:
        The same dict, with ``additionalProperties`` on ``ctx`` when the
        schema has a ``ValidationError`` with one.
    """
    validation_error = (
        schema.get("components", {})
        .get("schemas", {})
        .get("ValidationError", {})
    )
    context = validation_error.get("properties", {}).get("ctx")
    if context is not None:
        context["additionalProperties"] = True
    return schema
