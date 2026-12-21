"""Additions to the OpenAPI document FastAPI builds.

The API serves the OpenAPI 3.1 document FastAPI builds from the routes and
the Pydantic schemas, without translating it to another version (ADR 0020).
This module only documents what the routes leave out of it.
"""

from typing import Any

_WWW_AUTHENTICATE_HEADER: dict[str, Any] = {
    "description": (
        "The session challenge: where to sign in and which cookie carries "
        "the session (RFC 9110 section 15.5.2)."
    ),
    "schema": {"type": "string"},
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
