"""Spell schemas for list and detail endpoints."""

import uuid

from pydantic import Field, field_validator

from app.schemas.base import AppSchema
from app.schemas.book_membership import BookMembership
from app.schemas.content_source import ContentSource
from app.schemas.edition import EditionField
from app.schemas.spell_content import SrdSpellContent

# 1st, 2nd, 3rd, and th for the rest, the teens included (11th, 12th, 13th)
_ORDINAL_SUFFIXES = {1: "st", 2: "nd", 3: "rd"}
_TEENS = range(11, 14)


class SpellSummary(AppSchema):
    """Summary info for a spell, used in list endpoints."""

    id: uuid.UUID = Field(description="Unique identifier for the spell.")
    slug: str = Field(description="URL-safe unique identifier.")
    name: str = Field(description="The spell's name.")
    edition: EditionField
    level: str = Field(
        description="Level as a display string (e.g. 'Cantrip', '1st')."
    )
    school: str | None = Field(
        description="School of magic (e.g. 'evocation')."
    )
    book_memberships: list[BookMembership] | None = Field(
        default=None,
        description=(
            "The signed-in user's own books that contain this entry. Present "
            "only when requested via include=book_memberships; omitted for "
            "anonymous requests."
        ),
    )

    @field_validator("level", mode="before")
    @classmethod
    def format_level(cls, value: object) -> str:
        """Format the raw integer spell level as a display string.

        Args:
            value: The raw level value from the ORM row (int or None).

        Returns:
            A user-friendly string: "Cantrip" for level 0, ordinal strings
            ("1st", "2nd", "3rd", "4th" ...) for levels 1-9, and "Unknown"
            when the value is None.

        Raises:
            ValueError: If the value is not an int or None.
        """
        match value:
            case 0:
                return "Cantrip"
            case int() as n if n > 0:
                suffix = _ORDINAL_SUFFIXES.get(n % 10, "th")
                if n % 100 in _TEENS:
                    suffix = "th"
                return f"{n}{suffix}"
            case None:
                return "Unknown"
            case _:
                msg = f"Invalid spell level: {value!r}"
                raise ValueError(msg)


class SpellDetail(SpellSummary):
    """Full spell details, used in the detail endpoint."""

    content: SrdSpellContent = Field(
        description="Full source payload, with all original fields preserved."
    )
    content_source: ContentSource = Field(
        description="Provenance and licensing metadata for the entry."
    )
