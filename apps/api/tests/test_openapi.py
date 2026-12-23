"""Tests for the served OpenAPI document.

The API serves the OpenAPI 3.1 document FastAPI builds (ADR 0020), plus the
headers ``app.openapi`` documents for the routes. These tests read the
schema in process, without starting an HTTP server.
"""

from collections.abc import Iterator
from typing import Any

import pytest

from app.main import app
from app.merge_patch import MERGE_PATCH
from app.openapi import document_401_challenge, document_validation_context


def _objects(node: object) -> Iterator[dict[str, Any]]:
    """Yield every JSON object in a schema tree, depth first.

    Args:
        node: Any node of the schema (dict, list, or scalar).

    Yields:
        Each dict in the tree, starting with ``node`` itself.
    """
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from _objects(value)
    elif isinstance(node, list):
        for item in node:
            yield from _objects(item)


class TestOpenApi31:
    """The document is OpenAPI 3.1 as FastAPI builds it, not a 3.0 copy."""

    def test_serves_openapi_31(self) -> None:
        """The version string is 3.1.x."""
        assert app.openapi()["openapi"].startswith("3.1.")

    def test_no_openapi_30_nullable(self) -> None:
        """No schema carries 3.0's ``nullable: true``, which 3.1 dropped.

        A 3.1 reader ignores it, so a field marked only that way would read
        as never null.
        """
        schema = app.openapi()
        assert [o for o in _objects(schema) if o.get("nullable") is True] == []

    @pytest.mark.parametrize("name", ["BookSummary", "BookDetail"])
    def test_nullable_reference_keeps_null(self, name: str) -> None:
        """A system book's null owner is in the schema as ``anyOf`` with null.

        OpenAPI 3.0 could only put ``nullable`` next to the ``$ref``, where
        generators ignore it, so the generated types said every book has an
        owner.
        """
        owner = app.openapi()["components"]["schemas"][name]["properties"][
            "owner"
        ]
        assert owner["anyOf"] == [
            {"$ref": "#/components/schemas/Author"},
            {"type": "null"},
        ]


class TestDocument401Challenge:
    """WWW-Authenticate is documented on every 401 response."""

    def test_adds_header_to_401_only(self) -> None:
        schema: dict[str, Any] = {
            "paths": {
                "/a": {
                    "get": {
                        "responses": {
                            "200": {"description": "ok"},
                            "401": {"description": "no session"},
                        }
                    },
                    "parameters": [],
                },
            }
        }
        result = document_401_challenge(schema)
        responses = result["paths"]["/a"]["get"]["responses"]
        assert "WWW-Authenticate" in responses["401"]["headers"]
        assert "headers" not in responses["200"]

    def test_is_idempotent(self) -> None:
        schema: dict[str, Any] = {
            "paths": {"/a": {"get": {"responses": {"401": {}}}}}
        }
        first = document_401_challenge(schema)
        assert document_401_challenge(first) == first

    def test_served_schema_documents_every_401(self) -> None:
        responses = [
            response
            for operations in app.openapi()["paths"].values()
            for operation in operations.values()
            for code, response in operation["responses"].items()
            if code == "401"
        ]
        assert responses
        assert all("WWW-Authenticate" in r["headers"] for r in responses)


class TestDocumentValidationContext:
    """A validation error's ``ctx`` is documented as holding values."""

    def test_served_schema_names_context_values(self) -> None:
        """Generators type ``ctx`` as a map of values, not an empty object."""
        error = app.openapi()["components"]["schemas"]["ValidationError"]
        assert error["properties"]["ctx"]["additionalProperties"] is True

    def test_leaves_schema_without_validation_error(self) -> None:
        schema: dict[str, Any] = {"components": {"schemas": {}}}
        assert document_validation_context(schema) == {
            "components": {"schemas": {}}
        }

    def test_is_idempotent(self) -> None:
        schema: dict[str, Any] = {
            "components": {
                "schemas": {
                    "ValidationError": {
                        "properties": {"ctx": {"type": "object"}}
                    }
                }
            }
        }
        first = document_validation_context(schema)
        assert document_validation_context(first) == first


def test_every_201_documents_location() -> None:
    """Every 201 in the served schema documents Location.

    A 201 with content also documents Content-Location, since that content is
    the new resource; a link PUT's 201 has none. The headers are set at
    runtime (``set_created_location`` for creating POSTs); a new create route
    that forgets them fails here as well as in its own tests.
    """
    created = [
        (path, method, operation["responses"]["201"])
        for path, operations in app.openapi()["paths"].items()
        for method, operation in operations.items()
        if "201" in operation["responses"]
    ]
    assert created
    for path, method, response in created:
        headers = set(response.get("headers", {}))
        assert "Location" in headers, (method, path)
        if response.get("content"):
            assert "Content-Location" in headers, (method, path)


def test_every_patch_takes_merge_patch() -> None:
    """Every PATCH accepts JSON Merge Patch and documents its 415."""
    patches = [
        (path, operations["patch"])
        for path, operations in app.openapi()["paths"].items()
        if "patch" in operations
    ]
    assert patches
    for path, operation in patches:
        assert MERGE_PATCH in operation["requestBody"]["content"], path
        unsupported = operation["responses"]["415"]
        assert "Accept-Patch" in unsupported["headers"], path


def test_deprecated_success_statuses_document_both() -> None:
    """Routes moving to a new success status document both until they switch.

    Book content link PUTs move from 204 to 201 on create (#478), and
    resend-verification moves from 204 to 202 when it queues an email
    (#485). Both statuses stay in the schema through the deprecation window,
    so generated clients accept either; the switch drops the old one.
    """
    paths = app.openapi()["paths"]
    for content, param in (
        ("monsters", "monster_id"),
        ("spells", "spell_id"),
        ("items", "item_id"),
    ):
        path = f"/v1/books/{{book_id}}/{content}/{{{param}}}"
        responses = paths[path]["put"]["responses"]
        assert {"201", "204"} <= set(responses), path
        assert "Location" in responses["201"]["headers"], path

    resend = paths["/v1/auth/resend-verification"]["post"]["responses"]
    assert {"202", "204"} <= set(resend)
    schema = resend["202"]["content"]["application/json"]["schema"]
    assert schema["$ref"].endswith("/MessageResponse")


def test_deprecation_headers_are_documented_where_sent() -> None:
    """Each response that can carry the deprecation headers documents them.

    The book PATCH's 200 (plain JSON, #475), the link PUTs' 204 (a create,
    #478), and resend-verification's 204 (a queued email, #485). Framework
    404s and 405s (#484) have no operation to document them on.
    """
    paths = app.openapi()["paths"]
    patched = paths["/v1/books/{book_id}"]["patch"]["responses"]["200"]
    documented = [
        patched,
        paths["/v1/auth/resend-verification"]["post"]["responses"]["204"],
        *(
            paths[f"/v1/books/{{book_id}}/{content}/{{{param}}}"]["put"][
                "responses"
            ]["204"]
            for content, param in (
                ("monsters", "monster_id"),
                ("spells", "spell_id"),
                ("items", "item_id"),
            )
        ),
    ]
    for response in documented:
        assert {"Deprecation", "Sunset", "Link"} <= set(response["headers"])
    # the PATCH keeps its validator headers next to them
    assert "ETag" in patched["headers"]
