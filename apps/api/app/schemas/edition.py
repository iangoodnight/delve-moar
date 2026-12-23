"""The ``edition`` response field shared by the catalog summaries."""

from typing import Annotated

from pydantic import BeforeValidator, Field

from app.editions import ALL_EDITIONS, Edition, edition_for_namespace


def _from_namespace(value: object) -> object:
    # ORM rows hand over their source_namespace; map it to the edition
    if isinstance(value, str) and value not in ALL_EDITIONS:
        return edition_for_namespace(value)
    return value


EditionField = Annotated[
    Edition | None,
    BeforeValidator(_from_namespace),
    Field(
        validation_alias="source_namespace",
        description=(
            "SRD edition of the entry: '2014' (SRD 5.1) or '2024' (SRD 5.2). "
            "Null for homebrew content."
        ),
    ),
]
