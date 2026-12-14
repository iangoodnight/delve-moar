"""Tests for the OpenAPI 3.1 -> 3.0.3 schema downgrade utility.

These tests exercise the schema-tree transformation in isolation without
starting an HTTP server or touching the database.
"""

from typing import Any

from app.main import app
from app.merge_patch import MERGE_PATCH
from app.openapi import (
    _downgrade_nullable,
    _is_null_schema,
    document_401_challenge,
    downgrade_to_openapi_30,
)

# ---------------------------------------------------------------------------
# _downgrade_nullable
# ---------------------------------------------------------------------------


class TestDowngradeNullable:
    """Unit tests for the recursive anyOf-nullable rewriter."""

    def test_scalar_passthrough(self) -> None:
        """Non-dict, non-list values are returned unchanged."""
        assert _downgrade_nullable("hello") == "hello"
        assert _downgrade_nullable(42) == 42
        assert _downgrade_nullable(None) is None

    def test_list_recurses(self) -> None:
        """Lists are traversed and each element processed."""
        schema: list[Any] = [
            {"anyOf": [{"type": "string"}, {"type": "null"}]},
            {"type": "integer"},
        ]
        result = _downgrade_nullable(schema)
        assert result[0] == {"type": "string", "nullable": True}
        assert result[1] == {"type": "integer"}

    def test_simple_string_nullable(self) -> None:
        """str | None collapses to {type: string, nullable: true}."""
        schema = {"anyOf": [{"type": "string"}, {"type": "null"}]}
        assert _downgrade_nullable(schema) == {
            "type": "string",
            "nullable": True,
        }

    def test_integer_nullable_with_constraints(self) -> None:
        """int | None with ge/le constraints preserves those constraints."""
        schema = {
            "anyOf": [
                {"type": "integer", "minimum": 0, "maximum": 9},
                {"type": "null"},
            ]
        }
        assert _downgrade_nullable(schema) == {
            "type": "integer",
            "minimum": 0,
            "maximum": 9,
            "nullable": True,
        }

    def test_number_nullable(self) -> None:
        """Decimal | None (rendered as number) collapses correctly."""
        schema = {"anyOf": [{"type": "number"}, {"type": "null"}]}
        assert _downgrade_nullable(schema) == {
            "type": "number",
            "nullable": True,
        }

    def test_sibling_keys_preserved(self) -> None:
        """Keys alongside anyOf (e.g. description, title) are kept."""
        schema = {
            "anyOf": [{"type": "string"}, {"type": "null"}],
            "description": "A search term.",
            "title": "Search",
        }
        result = _downgrade_nullable(schema)
        assert result["type"] == "string"
        assert result["nullable"] is True
        assert result["description"] == "A search term."
        assert result["title"] == "Search"

    def test_sibling_keys_do_not_overwrite_type_schema_keys(self) -> None:
        """Sibling keys do not clobber keys already in the non-null schema."""
        schema = {
            "anyOf": [{"type": "string", "title": "Inner"}, {"type": "null"}],
            "title": "Outer",
        }
        result = _downgrade_nullable(schema)
        # The non-null schema's title wins (setdefault semantics).
        assert result["title"] == "Inner"

    def test_no_anyof_dict_passthrough(self) -> None:
        """Dicts without anyOf are returned with values recursed but intact."""
        schema = {"type": "string", "description": "plain"}
        assert _downgrade_nullable(schema) == {
            "type": "string",
            "description": "plain",
        }

    # --- _is_null_schema ------------------------------------------------

    def test_is_null_schema_exact_match(self) -> None:
        """Exact {type: null} is identified as a null schema."""
        assert _is_null_schema({"type": "null"}) is True

    def test_is_null_schema_with_extra_keys(self) -> None:
        """A null schema with extra fields (e.g. title) is still identified."""
        assert _is_null_schema({"type": "null", "title": "NoneType"}) is True

    def test_is_null_schema_non_null_type(self) -> None:
        """A dict with a non-null type is not a null schema."""
        assert _is_null_schema({"type": "string"}) is False

    def test_is_null_schema_non_dict(self) -> None:
        """Non-dict values are not null schemas."""
        assert _is_null_schema("null") is False
        assert _is_null_schema(None) is False

    # --- multiple non-null branches -------------------------------------

    def test_decimal_nullable_three_way_anyof(self) -> None:
        """Decimal | None generates a 3-branch anyOf; null is removed.

        Pydantic v2 emits number + string-pattern + null for Decimal | None.
        The null branch should be removed and nullable: true hoisted.
        """
        schema = {
            "anyOf": [
                {"type": "number", "minimum": 0.0},
                {"type": "string", "pattern": "^[+-]?\\d*$"},
                {"type": "null"},
            ],
            "title": "Cr Min",
        }
        result = _downgrade_nullable(schema)
        assert result["nullable"] is True
        assert "anyOf" in result
        assert not any(
            s.get("type") == "null"
            for s in result["anyOf"]
            if isinstance(s, dict)
        )
        assert result["title"] == "Cr Min"

    def test_multi_branch_anyof_null_removed_nullable_hoisted(self) -> None:
        """Multiple non-null branches: null removed, nullable hoisted."""
        schema = {
            "anyOf": [
                {"type": "string"},
                {"type": "integer"},
                {"type": "null"},
            ]
        }
        result = _downgrade_nullable(schema)
        assert result["nullable"] is True
        assert len(result["anyOf"]) == 2
        assert not any(
            s.get("type") == "null"
            for s in result["anyOf"]
            if isinstance(s, dict)
        )

    def test_anyof_without_null_left_alone(self) -> None:
        """anyOf with no null branch is not touched."""
        schema = {"anyOf": [{"type": "string"}, {"type": "integer"}]}
        result = _downgrade_nullable(schema)
        assert "anyOf" in result
        assert "nullable" not in result

    def test_nested_schemas_are_recursed(self) -> None:
        """Nullable anyOf patterns nested inside other dicts are rewritten."""
        schema = {
            "properties": {
                "name": {"anyOf": [{"type": "string"}, {"type": "null"}]},
                "count": {"type": "integer"},
            }
        }
        result = _downgrade_nullable(schema)
        assert result["properties"]["name"] == {
            "type": "string",
            "nullable": True,
        }
        assert result["properties"]["count"] == {"type": "integer"}


# ---------------------------------------------------------------------------
# downgrade_to_openapi_30
# ---------------------------------------------------------------------------


class TestDowngradeToOpenapi30:
    """Unit tests for the top-level schema downgrade function."""

    def test_sets_version_string(self) -> None:
        """The openapi field is set to '3.0.3'."""
        schema: dict[str, Any] = {"openapi": "3.1.0", "info": {}, "paths": {}}
        result = downgrade_to_openapi_30(schema)
        assert result["openapi"] == "3.0.3"

    def test_rewrites_nullable_params_in_paths(self) -> None:
        """Nullable query params inside paths are rewritten end-to-end."""
        schema: dict[str, Any] = {
            "openapi": "3.1.0",
            "paths": {
                "/v1/monsters": {
                    "get": {
                        "parameters": [
                            {
                                "name": "search",
                                "in": "query",
                                "schema": {
                                    "anyOf": [
                                        {"type": "string"},
                                        {"type": "null"},
                                    ]
                                },
                            }
                        ]
                    }
                }
            },
        }
        result = downgrade_to_openapi_30(schema)
        param_schema = result["paths"]["/v1/monsters"]["get"]["parameters"][0][
            "schema"
        ]
        assert param_schema == {"type": "string", "nullable": True}

    def test_rewrites_decimal_nullable_params_in_paths(self) -> None:
        """Decimal | None three-branch anyOf is rewritten end-to-end."""
        schema: dict[str, Any] = {
            "openapi": "3.1.0",
            "paths": {
                "/v1/monsters": {
                    "get": {
                        "parameters": [
                            {
                                "name": "cr_min",
                                "in": "query",
                                "schema": {
                                    "anyOf": [
                                        {"type": "number", "minimum": 0.0},
                                        {"type": "string", "pattern": "^\\d+$"},
                                        {"type": "null"},
                                    ],
                                    "title": "Cr Min",
                                },
                            }
                        ]
                    }
                }
            },
        }
        result = downgrade_to_openapi_30(schema)
        param_schema = result["paths"]["/v1/monsters"]["get"]["parameters"][0][
            "schema"
        ]
        assert param_schema["nullable"] is True
        assert not any(
            s.get("type") == "null"
            for s in param_schema["anyOf"]
            if isinstance(s, dict)
        )

    def test_idempotent(self) -> None:
        """Calling the function twice produces the same result."""
        schema: dict[str, Any] = {
            "openapi": "3.1.0",
            "paths": {
                "/test": {
                    "get": {
                        "parameters": [
                            {
                                "schema": {
                                    "anyOf": [
                                        {"type": "string"},
                                        {"type": "null"},
                                    ]
                                }
                            }
                        ]
                    }
                }
            },
        }
        first = downgrade_to_openapi_30(schema)
        second = downgrade_to_openapi_30(first)
        assert first == second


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
