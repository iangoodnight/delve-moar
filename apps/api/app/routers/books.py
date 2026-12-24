"""Book endpoints -- content collections (ADR 0014).

CRUD for user-owned books plus read access to the public system books
(the SRD catalog) and to books shared through a campaign. Reads follow the
read rule in ``app.authz`` (yours, public, or enabled on a campaign you
belong to); writes are owner-only and never touch system books. A book can
hold homebrew its reader may not read, so its content is filtered by the
rule for content there too (ADR 0019).
"""

import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Body, Depends, Query, Request, Response, status
from sqlalchemy import Select, func, select

from app.auth.dependencies import CurrentUser, require_csrf
from app.authz import (
    ITEM_LINK,
    MONSTER_LINK,
    SPELL_LINK,
    BookLink,
    get_readable_book,
    get_writable_book,
    readable_books_predicate,
    readable_content_predicate,
    shared_books_predicate,
)
from app.db import DbSession
from app.dependencies import (
    Listing,
    SearchFilter,
    ordering_dep,
    search_dep,
)
from app.deprecations import (
    BOOK_PATCH_JSON,
    LINK_PUT_CREATED_204,
    mark_deprecated,
    with_deprecation_headers,
)
from app.exceptions import get_or_404
from app.merge_patch import (
    MERGE_PATCH,
    UNSUPPORTED_PATCH_RESPONSE,
    json_alias_request_body,
    require_merge_patch,
)
from app.models import Book, Item, Monster, Spell, User
from app.preconditions import (
    PATCHED_RESPONSE,
    PRECONDITION_FAILED_RESPONSE,
    ConditionalWrite,
    WritePreconditions,
)
from app.schemas.books import BookCreate, BookDetail, BookSummary, BookUpdate
from app.schemas.errors import ErrorResponse
from app.schemas.items import ItemSummary
from app.schemas.monsters import MonsterSummary
from app.schemas.pagination import PaginatedResultset
from app.schemas.spells import SpellSummary
from app.utils import (
    CREATED_RESPONSE,
    build_links,
    fetch_page,
    owner_handles,
    paginate,
    set_created_location,
)

router = APIRouter(prefix="/books", tags=["Books"])

_BOOK_ORDERING = ordering_dep(
    {
        "name": Book.name,
        "created_at": Book.created_at,
        "updated_at": Book.updated_at,
    },
    default="name:asc",
)
BookOrdering = Annotated[list[Any], Depends(_BOOK_ORDERING)]

_BOOK_SEARCH = search_dep([Book.name, Book.description])
BookSearch = Annotated[SearchFilter, Depends(_BOOK_SEARCH)]

# Book-content listing mirrors each SRD list endpoint's search and ordering.
_BOOK_MONSTER_ORDERING = ordering_dep(
    {
        "challenge_rating": Monster.challenge_rating,
        "monster_type": Monster.monster_type,
        "name": Monster.name,
    },
    default="challenge_rating:asc,name:asc",
)
BookMonsterOrdering = Annotated[list[Any], Depends(_BOOK_MONSTER_ORDERING)]
_BOOK_MONSTER_SEARCH = search_dep([Monster.name, Monster.monster_type])
BookMonsterSearch = Annotated[SearchFilter, Depends(_BOOK_MONSTER_SEARCH)]

_BOOK_SPELL_ORDERING = ordering_dep(
    {"level": Spell.level, "name": Spell.name, "school": Spell.school},
    default="level:asc,name:asc",
)
BookSpellOrdering = Annotated[list[Any], Depends(_BOOK_SPELL_ORDERING)]
_BOOK_SPELL_SEARCH = search_dep([Spell.name])
BookSpellSearch = Annotated[SearchFilter, Depends(_BOOK_SPELL_SEARCH)]

_BOOK_ITEM_ORDERING = ordering_dep(
    {
        "item_category": Item.item_category,
        "name": Item.name,
        "rarity": Item.rarity,
    },
    default="item_category:asc,name:asc",
)
BookItemOrdering = Annotated[list[Any], Depends(_BOOK_ITEM_ORDERING)]
_BOOK_ITEM_SEARCH = search_dep([Item.name, Item.item_category])
BookItemSearch = Annotated[SearchFilter, Depends(_BOOK_ITEM_SEARCH)]


@dataclass(frozen=True)
class BookListing(Listing):
    """Paging, ordering, and search for the list of books."""

    ordering: BookOrdering
    search: BookSearch


@dataclass(frozen=True)
class BookMonsterListing(Listing):
    """Paging, ordering, and search for a book's monsters."""

    ordering: BookMonsterOrdering
    search: BookMonsterSearch


@dataclass(frozen=True)
class BookSpellListing(Listing):
    """Paging, ordering, and search for a book's spells."""

    ordering: BookSpellOrdering
    search: BookSpellSearch


@dataclass(frozen=True)
class BookItemListing(Listing):
    """Paging, ordering, and search for a book's items."""

    ordering: BookItemOrdering
    search: BookItemSearch


@dataclass(frozen=True)
class _ContentKind:
    """One kind of content a book holds.

    Attributes:
        link: The content's model, and how it joins to books.
        resource: The content's name in a 404 (``"monster"``, ...).
    """

    link: BookLink
    resource: str


_MONSTERS = _ContentKind(link=MONSTER_LINK, resource="monster")
_SPELLS = _ContentKind(link=SPELL_LINK, resource="spell")
_ITEMS = _ContentKind(link=ITEM_LINK, resource="item")


def _detail(
    book: Book,
    user: User,
    handles: Mapping[uuid.UUID, str],
    *,
    counts: tuple[int, int, int],
) -> BookDetail:
    """Project a book to its detail view with per-resource content counts."""
    monsters, spells, items = counts
    return BookDetail(
        **BookSummary.from_book(book, user, handles).model_dump(),
        monster_count=monsters,
        spell_count=spells,
        item_count=items,
    )


async def _load_detail(db: DbSession, book: Book, user: User) -> BookDetail:
    """Build the detail view a GET of this book returns."""
    handles = await owner_handles(db, [book.owner_id], user)
    return _detail(
        book, user, handles, counts=await _content_counts(db, book.id, user)
    )


def _readable_content(
    book_id: uuid.UUID, user: User, kind: _ContentKind
) -> Select[Any]:
    """Select a book's content of one kind, less what the user may not read.

    A book can hold homebrew that its reader may not read, such as a DM's
    entry in a player's book after the DM stops sharing it (ADR 0019). The
    book's lists, counts, and link checks all start here, so they leave out
    the same entries.
    """
    link = kind.link
    return (
        select(link.content)
        .join(link.model, link.key == link.content.id)
        .where(
            link.model.book_id == book_id,
            readable_content_predicate(user, link),
        )
    )


async def _content_counts(
    db: DbSession, book_id: uuid.UUID, user: User
) -> tuple[int, int, int]:
    """Return a book's (monster, spell, item) counts, as the user sees it."""
    counts: list[int] = []
    for kind in (_MONSTERS, _SPELLS, _ITEMS):
        total = await db.scalar(
            _readable_content(book_id, user, kind).with_only_columns(
                func.count(), maintain_column_froms=True
            )
        )
        counts.append(total or 0)
    return counts[0], counts[1], counts[2]


@router.get(
    "",
    summary="List books",
)
async def list_books(
    *,
    request: Request,
    db: DbSession,
    user: CurrentUser,
    listing: Annotated[BookListing, Depends()],
    scope: Annotated[
        Literal["all", "owned", "shared"],
        Query(
            description=(
                "Which books to include: 'all' (every book you can read: "
                "yours, public books, and books shared with you), 'owned' "
                "(only books you created), or 'shared' (only books shared "
                "with you through a campaign you belong to)."
            ),
        ),
    ] = "all",
) -> PaginatedResultset[BookSummary]:
    """List readable books, or only your own, or only those shared with you."""
    if scope == "owned":
        stmt = select(Book).where(Book.owner_id == user.id)
    elif scope == "shared":
        stmt = select(Book).where(shared_books_predicate(user))
    else:
        stmt = select(Book).where(readable_books_predicate(user))
    if listing.search.where is not None:
        stmt = stmt.where(listing.search.where)
    total, rows = await fetch_page(
        db,
        stmt,
        ordering=[*listing.search.order_priority, *listing.ordering],
        params=listing.params,
    )
    handles = await owner_handles(db, (book.owner_id for book in rows), user)
    return paginate(
        data=[BookSummary.from_book(book, user, handles) for book in rows],
        total=total,
        params=listing.params,
        links=build_links(
            request,
            total,
            offset=listing.params.offset,
            limit=listing.params.limit,
        ),
    )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    summary="Create a book",
    dependencies=[Depends(require_csrf)],
    responses=CREATED_RESPONSE,
)
async def create_book(
    payload: BookCreate,
    *,
    request: Request,
    response: Response,
    db: DbSession,
    user: CurrentUser,
) -> BookDetail:
    """Create a new, empty book owned by the current user.

    The new book's path is in `Location`.
    """
    book = Book(
        owner_id=user.id, name=payload.name, description=payload.description
    )
    db.add(book)
    await db.flush()
    await db.refresh(book)
    await db.commit()
    set_created_location(request, response, "get_book", book_id=book.id)
    handles = await owner_handles(db, [book.owner_id], user)
    return _detail(book, user, handles, counts=(0, 0, 0))


@router.get(
    "/{book_id}",
    summary="Get a book",
    responses={
        status.HTTP_404_NOT_FOUND: {
            "model": ErrorResponse,
            "description": "Book not found",
        },
    },
)
async def get_book(
    book_id: uuid.UUID, db: DbSession, user: CurrentUser
) -> BookDetail:
    """Get a book you can read (yours, public, or shared) with its counts."""
    book = await get_readable_book(db, book_id, user)
    return await _load_detail(db, book, user)


@router.patch(
    "/{book_id}",
    summary="Update a book",
    dependencies=[
        Depends(require_csrf),
        Depends(require_merge_patch(deprecated_json=BOOK_PATCH_JSON)),
    ],
    openapi_extra=json_alias_request_body("BookUpdate"),
    responses=with_deprecation_headers(
        {
            **PATCHED_RESPONSE,
            **UNSUPPORTED_PATCH_RESPONSE,
            **PRECONDITION_FAILED_RESPONSE,
            status.HTTP_403_FORBIDDEN: {
                "model": ErrorResponse,
                "description": "Not the book's owner",
            },
            status.HTTP_404_NOT_FOUND: {
                "model": ErrorResponse,
                "description": "Book not found",
            },
        },
        status.HTTP_200_OK,
        "the update was sent as the deprecated `application/json`",
    ),
)
async def update_book(
    book_id: uuid.UUID,
    payload: Annotated[BookUpdate, Body(media_type=MERGE_PATCH)],
    *,
    write: Annotated[ConditionalWrite, Depends()],
    db: DbSession,
    user: CurrentUser,
) -> BookDetail:
    """Update a book's name and/or description with a JSON Merge Patch.

    Owner-only. Send `application/merge-patch+json`: a member left out is
    unchanged, `description: null` clears it, and `name: null` is a 422.
    Sending `application/json` still works but is deprecated. Send the
    book's `ETag` in `If-Match` to update only the version you loaded; the
    response carries the new one.
    """
    book = await get_writable_book(db, book_id, user)
    await write.preconditions.check(
        db, book, lambda: _load_detail(db, book, user)
    )
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(book, field, value)
    await db.commit()
    await db.refresh(book)
    detail = await _load_detail(db, book, user)
    write.send_validators(detail)
    return detail


@router.delete(
    "/{book_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a book",
    dependencies=[Depends(require_csrf)],
    responses={
        **PRECONDITION_FAILED_RESPONSE,
        status.HTTP_403_FORBIDDEN: {
            "model": ErrorResponse,
            "description": "Not the book's owner",
        },
        status.HTTP_404_NOT_FOUND: {
            "model": ErrorResponse,
            "description": "Book not found",
        },
    },
)
async def delete_book(
    book_id: uuid.UUID,
    *,
    preconditions: WritePreconditions,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Delete a book and its content memberships (owner-only).

    The owned content itself is untouched; only the collection and its
    join rows are removed. Send the book's `ETag` in `If-Match` to delete
    only the version you loaded.
    """
    book = await get_writable_book(db, book_id, user)
    await preconditions.check(db, book, lambda: _load_detail(db, book, user))
    await db.delete(book)
    await db.commit()


async def _list_content(
    request: Request,
    db: DbSession,
    stmt: Select[Any],
    *,
    listing: Listing,
    summary: type[Any],
) -> PaginatedResultset[Any]:
    """List the content ``stmt`` selects from a book, paged and filtered.

    Args:
        request: The request, for the links to other pages.
        db: The request's database session.
        stmt: The book's content, from ``_readable_content``.
        listing: The page, order, and search the client asked for.
        summary: The schema of each entry in the list.

    Returns:
        One page of entries, in the list envelope.
    """
    if listing.search.where is not None:
        stmt = stmt.where(listing.search.where)
    total, rows = await fetch_page(
        db,
        stmt,
        ordering=[*listing.search.order_priority, *listing.ordering],
        params=listing.params,
    )
    return paginate(
        data=[summary.model_validate(row) for row in rows],
        total=total,
        params=listing.params,
        links=build_links(
            request,
            total,
            offset=listing.params.offset,
            limit=listing.params.limit,
        ),
    )


async def _add_content(
    db: DbSession,
    book_id: uuid.UUID,
    user: User,
    *,
    kind: _ContentKind,
    content_id: uuid.UUID,
) -> bool:
    """Add a content row to a book (idempotent); 404 unless it is readable.

    An entry the user may not read answers like one that does not exist, so
    adding an id never reveals whether someone's homebrew is behind it.

    Args:
        db: The request's database session.
        book_id: The book to add the content to.
        user: The user adding it, who owns the book.
        kind: The kind of content.
        content_id: The content to add.

    Returns:
        True if this call created the link, False if it already existed.
    """
    content = kind.link.content
    get_or_404(
        await db.scalar(
            select(content.id).where(
                content.id == content_id,
                readable_content_predicate(user, kind.link),
            )
        ),
        resource=kind.resource,
        identifier=str(content_id),
    )
    existing = await db.scalar(
        select(kind.link.model).where(
            kind.link.model.book_id == book_id, kind.link.key == content_id
        )
    )
    if existing is not None:
        return False
    db.add(kind.link.model(book_id=book_id, **{kind.link.key.key: content_id}))
    await db.commit()
    return True


async def _assert_content_linked(
    db: DbSession,
    book_id: uuid.UUID,
    user: User,
    *,
    kind: _ContentKind,
    content_id: uuid.UUID,
) -> None:
    """404 unless the user sees the content in the book (a link's GET)."""
    content = kind.link.content
    get_or_404(
        await db.scalar(
            _readable_content(book_id, user, kind)
            .where(content.id == content_id)
            .with_only_columns(content.id)
        ),
        resource=kind.resource,
        identifier=str(content_id),
    )


async def _remove_content(
    db: DbSession,
    book_id: uuid.UUID,
    *,
    kind: _ContentKind,
    content_id: uuid.UUID,
) -> None:
    """Remove a content row from a book (idempotent).

    There is no read check, so a book's owner can clear out an entry that is
    no longer shared with them.
    """
    existing = await db.scalar(
        select(kind.link.model).where(
            kind.link.model.book_id == book_id, kind.link.key == content_id
        )
    )
    if existing is not None:
        await db.delete(existing)
        await db.commit()


_NOT_FOUND: dict[int | str, dict[str, Any]] = {
    status.HTTP_404_NOT_FOUND: {
        "model": ErrorResponse,
        "description": "Book or content not found",
    },
}
_FORBIDDEN_OR_NOT_FOUND: dict[int | str, dict[str, Any]] = {
    status.HTTP_403_FORBIDDEN: {
        "model": ErrorResponse,
        "description": "Not the book's owner",
    },
    **_NOT_FOUND,
}
# A content link PUT answers 204 whether or not it created the link. HTTP
# says a PUT that creates its target answers 201, but these routes shipped
# in v0.1.3 and a client may check for 204, so the switch goes through the
# deprecation process (#478): 201 is documented now so clients accept both,
# and the routes start sending it once the notice window has passed.
_LINK_PUT_RESPONSES = with_deprecation_headers(
    {
        status.HTTP_201_CREATED: {
            "description": "The link was created. Not sent yet: a create "
            "answers 204 until the deprecation window ends, then 201.",
            "headers": {
                "Location": {
                    "description": "The link this request created: its own "
                    "path, since a PUT creates its target.",
                    "schema": {"type": "string"},
                },
            },
        },
        status.HTTP_204_NO_CONTENT: {
            "description": "The link already existed. Until the deprecation "
            "window ends, a create answers 204 too (deprecated).",
        },
        **_FORBIDDEN_OR_NOT_FOUND,
    },
    status.HTTP_204_NO_CONTENT,
    "the PUT created the link, which will answer 201 once the deprecation "
    "window ends",
)


@router.get(
    "/{book_id}/monsters",
    summary="List a book's monsters",
    responses=_NOT_FOUND,
)
async def list_book_monsters(
    book_id: uuid.UUID,
    *,
    request: Request,
    db: DbSession,
    user: CurrentUser,
    listing: Annotated[BookMonsterListing, Depends()],
) -> PaginatedResultset[MonsterSummary]:
    """List the monsters in a readable book."""
    await get_readable_book(db, book_id, user)
    return await _list_content(
        request,
        db,
        _readable_content(book_id, user, _MONSTERS),
        listing=listing,
        summary=MonsterSummary,
    )


@router.get(
    "/{book_id}/monsters/{monster_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Check whether a monster is in a book",
    responses=_NOT_FOUND,
)
async def get_book_monster(
    book_id: uuid.UUID,
    monster_id: uuid.UUID,
    *,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """204 if the monster is in a book you can read, else 404.

    A link has no content of its own, so a found link answers 204.
    """
    await get_readable_book(db, book_id, user)
    await _assert_content_linked(
        db, book_id, user, kind=_MONSTERS, content_id=monster_id
    )


@router.put(
    "/{book_id}/monsters/{monster_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Add a monster to a book",
    dependencies=[Depends(require_csrf)],
    responses=_LINK_PUT_RESPONSES,
)
async def add_book_monster(
    book_id: uuid.UUID,
    monster_id: uuid.UUID,
    *,
    response: Response,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Add a monster to a book the user owns (idempotent).

    Answers 204 today whether or not the monster was already in the book.
    A create will answer 201 with `Location` once the deprecation window
    has passed, so accept both.
    """
    book = await get_writable_book(db, book_id, user)
    created = await _add_content(
        db, book.id, user, kind=_MONSTERS, content_id=monster_id
    )
    if created:
        mark_deprecated(response, LINK_PUT_CREATED_204)


@router.delete(
    "/{book_id}/monsters/{monster_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a monster from a book",
    dependencies=[Depends(require_csrf)],
    responses=_FORBIDDEN_OR_NOT_FOUND,
)
async def remove_book_monster(
    book_id: uuid.UUID,
    monster_id: uuid.UUID,
    *,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Remove a monster from a book the user owns (idempotent)."""
    book = await get_writable_book(db, book_id, user)
    await _remove_content(db, book.id, kind=_MONSTERS, content_id=monster_id)


@router.get(
    "/{book_id}/spells",
    summary="List a book's spells",
    responses=_NOT_FOUND,
)
async def list_book_spells(
    book_id: uuid.UUID,
    *,
    request: Request,
    db: DbSession,
    user: CurrentUser,
    listing: Annotated[BookSpellListing, Depends()],
) -> PaginatedResultset[SpellSummary]:
    """List the spells in a readable book."""
    await get_readable_book(db, book_id, user)
    return await _list_content(
        request,
        db,
        _readable_content(book_id, user, _SPELLS),
        listing=listing,
        summary=SpellSummary,
    )


@router.get(
    "/{book_id}/spells/{spell_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Check whether a spell is in a book",
    responses=_NOT_FOUND,
)
async def get_book_spell(
    book_id: uuid.UUID,
    spell_id: uuid.UUID,
    *,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """204 if the spell is in a book you can read, else 404.

    A link has no content of its own, so a found link answers 204.
    """
    await get_readable_book(db, book_id, user)
    await _assert_content_linked(
        db, book_id, user, kind=_SPELLS, content_id=spell_id
    )


@router.put(
    "/{book_id}/spells/{spell_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Add a spell to a book",
    dependencies=[Depends(require_csrf)],
    responses=_LINK_PUT_RESPONSES,
)
async def add_book_spell(
    book_id: uuid.UUID,
    spell_id: uuid.UUID,
    *,
    response: Response,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Add a spell to a book the user owns (idempotent).

    Answers 204 today whether or not the spell was already in the book.
    A create will answer 201 with `Location` once the deprecation window
    has passed, so accept both.
    """
    book = await get_writable_book(db, book_id, user)
    created = await _add_content(
        db, book.id, user, kind=_SPELLS, content_id=spell_id
    )
    if created:
        mark_deprecated(response, LINK_PUT_CREATED_204)


@router.delete(
    "/{book_id}/spells/{spell_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a spell from a book",
    dependencies=[Depends(require_csrf)],
    responses=_FORBIDDEN_OR_NOT_FOUND,
)
async def remove_book_spell(
    book_id: uuid.UUID,
    spell_id: uuid.UUID,
    *,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Remove a spell from a book the user owns (idempotent)."""
    book = await get_writable_book(db, book_id, user)
    await _remove_content(db, book.id, kind=_SPELLS, content_id=spell_id)


@router.get(
    "/{book_id}/items",
    summary="List a book's items",
    responses=_NOT_FOUND,
)
async def list_book_items(
    book_id: uuid.UUID,
    *,
    request: Request,
    db: DbSession,
    user: CurrentUser,
    listing: Annotated[BookItemListing, Depends()],
) -> PaginatedResultset[ItemSummary]:
    """List the items in a readable book."""
    await get_readable_book(db, book_id, user)
    return await _list_content(
        request,
        db,
        _readable_content(book_id, user, _ITEMS),
        listing=listing,
        summary=ItemSummary,
    )


@router.get(
    "/{book_id}/items/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Check whether a item is in a book",
    responses=_NOT_FOUND,
)
async def get_book_item(
    book_id: uuid.UUID,
    item_id: uuid.UUID,
    *,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """204 if the item is in a book you can read, else 404.

    A link has no content of its own, so a found link answers 204.
    """
    await get_readable_book(db, book_id, user)
    await _assert_content_linked(
        db, book_id, user, kind=_ITEMS, content_id=item_id
    )


@router.put(
    "/{book_id}/items/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Add an item to a book",
    dependencies=[Depends(require_csrf)],
    responses=_LINK_PUT_RESPONSES,
)
async def add_book_item(
    book_id: uuid.UUID,
    item_id: uuid.UUID,
    *,
    response: Response,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Add an item to a book the user owns (idempotent).

    Answers 204 today whether or not the item was already in the book.
    A create will answer 201 with `Location` once the deprecation window
    has passed, so accept both.
    """
    book = await get_writable_book(db, book_id, user)
    created = await _add_content(
        db, book.id, user, kind=_ITEMS, content_id=item_id
    )
    if created:
        mark_deprecated(response, LINK_PUT_CREATED_204)


@router.delete(
    "/{book_id}/items/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove an item from a book",
    dependencies=[Depends(require_csrf)],
    responses=_FORBIDDEN_OR_NOT_FOUND,
)
async def remove_book_item(
    book_id: uuid.UUID,
    item_id: uuid.UUID,
    *,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Remove an item from a book the user owns (idempotent)."""
    book = await get_writable_book(db, book_id, user)
    await _remove_content(db, book.id, kind=_ITEMS, content_id=item_id)
