"""Books schemas -- content collections (ADR 0014)."""

import uuid
from collections.abc import Mapping
from datetime import datetime
from typing import TYPE_CHECKING, Annotated, Literal, Self

from pydantic import BeforeValidator, Field
from pydantic.json_schema import SkipJsonSchema

from app.schemas.auth import Author
from app.schemas.base import AppSchema, reject_null

if TYPE_CHECKING:
    from app.models import Book, User


class BookCreate(AppSchema):
    """Payload to create a book."""

    name: str = Field(
        min_length=1, max_length=255, description="Display name for the book."
    )
    description: str | None = Field(
        default=None,
        max_length=2000,
        description="Optional longer description of the book.",
    )


class BookUpdate(AppSchema):
    """A JSON Merge Patch for a book (RFC 7396).

    A member left out is unchanged. `description: null` clears the
    description. `name` cannot be removed, so `name: null` is a 422.
    Members a book does not have are ignored.
    """

    name: Annotated[
        str | SkipJsonSchema[None],
        Field(
            min_length=1,
            max_length=255,
            description="New display name for the book. Cannot be null.",
        ),
        BeforeValidator(reject_null),
    ] = None
    description: str | None = Field(
        default=None,
        max_length=2000,
        description="New description for the book, or null to clear it.",
    )


class BookSummary(AppSchema):
    """A book as shown in list views."""

    id: uuid.UUID = Field(description="Unique identifier for the book.")
    name: str = Field(description="Display name of the book.")
    slug: str | None = Field(
        description="Stable handle for system books; null for user books."
    )
    description: str | None = Field(description="Longer description, if any.")
    is_public: bool = Field(
        description="Whether the book is readable by anyone."
    )
    is_system: bool = Field(
        description="Whether this is a read-only system book (e.g. the SRD)."
    )
    owner: Author | None = Field(
        description="Public author projection, or null for a system book."
    )
    role: Literal["owner", "reader"] = Field(
        description=(
            "Your relationship to this book: 'owner' if you created it and "
            "can change it, 'reader' if you can only read it (a system "
            "book, a public book, or one shared with you through a "
            "campaign)."
        )
    )
    created_at: datetime = Field(description="When the book was created.")
    updated_at: datetime = Field(description="When the book was last updated.")

    @classmethod
    def from_book(
        cls, book: "Book", viewer: "User", handles: Mapping[uuid.UUID, str]
    ) -> Self:
        """Project a book to its summary as ``viewer`` sees it.

        The one projection the books and campaigns routers share, so a book
        reads the same wherever it is listed.

        Args:
            book: The book ORM object.
            viewer: The user the response is for.
            handles: Owner ids to public handles for the page, from
                ``app.utils.owner_handles``.

        Returns:
            A ``BookSummary`` naming the book's author in ``owner`` (null for
            a system book) and saying in ``role`` whether ``viewer`` owns it.
        """
        handle = None if book.owner_id is None else handles.get(book.owner_id)
        return cls(
            id=book.id,
            name=book.name,
            slug=book.slug,
            description=book.description,
            is_public=book.is_public,
            is_system=book.is_system,
            owner=None if handle is None else Author(username=handle),
            role="owner" if book.owner_id == viewer.id else "reader",
            created_at=book.created_at,
            updated_at=book.updated_at,
        )


class BookDetail(BookSummary):
    """A single book with the count of content it holds, by resource type."""

    monster_count: int = Field(description="Number of monsters in the book.")
    spell_count: int = Field(description="Number of spells in the book.")
    item_count: int = Field(description="Number of items in the book.")
