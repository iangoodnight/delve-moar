"""Book endpoints -- content collections (ADR 0014).

CRUD for user-owned books plus read access to the public system books
(the SRD catalog) and to books shared through a campaign. Reads follow the
read rule in ``app.authz`` (yours, public, or enabled on a campaign you
belong to); writes are owner-only and never touch system books.
"""

import uuid
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Body, Depends, Query, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import InstrumentedAttribute

from app.auth.dependencies import CurrentUser, require_csrf
from app.authz import (
    get_readable_book,
    get_writable_book,
    readable_books_predicate,
    shared_books_predicate,
)
from app.db import DbSession
from app.dependencies import (
    Pagination,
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
from app.models import (
    Book,
    BookItem,
    BookMonster,
    BookSpell,
    Item,
    Monster,
    Spell,
    User,
)
from app.preconditions import (
    PATCHED_RESPONSE,
    PRECONDITION_FAILED_RESPONSE,
    WritePreconditions,
    set_updated_validators,
)
from app.schemas.auth import Author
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


def _summary(book: Book, user: User) -> BookSummary:
    """Project a book to its summary, attaching the owner handle if mine."""
    owner = Author(username=user.username) if book.owner_id == user.id else None
    return BookSummary(
        id=book.id,
        name=book.name,
        slug=book.slug,
        description=book.description,
        is_public=book.is_public,
        is_system=book.is_system,
        owner=owner,
        created_at=book.created_at,
        updated_at=book.updated_at,
    )


def _detail(book: Book, user: User, counts: tuple[int, int, int]) -> BookDetail:
    """Project a book to its detail view with per-resource content counts."""
    monsters, spells, items = counts
    return BookDetail(
        **_summary(book, user).model_dump(),
        monster_count=monsters,
        spell_count=spells,
        item_count=items,
    )


async def _load_detail(db: DbSession, book: Book, user: User) -> BookDetail:
    """Build the detail view a GET of this book returns."""
    return _detail(book, user, await _content_counts(db, book.id))


async def _content_counts(
    db: DbSession, book_id: uuid.UUID
) -> tuple[int, int, int]:
    """Return the (monster, spell, item) counts for a book."""
    counts: list[int] = []
    for join in (BookMonster, BookSpell, BookItem):
        total = await db.scalar(
            select(func.count())
            .select_from(join)
            .where(join.book_id == book_id)
        )
        counts.append(total or 0)
    return counts[0], counts[1], counts[2]


@router.get(
    "",
    response_model=PaginatedResultset[BookSummary],
    summary="List books",
)
async def list_books(
    request: Request,
    db: DbSession,
    user: CurrentUser,
    params: Pagination,
    ordering: BookOrdering,
    search: BookSearch,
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
    if search.where is not None:
        stmt = stmt.where(search.where)
    total, rows = await fetch_page(
        db,
        stmt,
        ordering=[*search.order_priority, *ordering],
        params=params,
    )
    return paginate(
        data=[_summary(book, user) for book in rows],
        total=total,
        params=params,
        links=build_links(request, total, params.offset, params.limit),
    )


@router.post(
    "",
    response_model=BookDetail,
    status_code=status.HTTP_201_CREATED,
    summary="Create a book",
    dependencies=[Depends(require_csrf)],
    responses=CREATED_RESPONSE,
)
async def create_book(
    payload: BookCreate,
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
    return _detail(book, user, (0, 0, 0))


@router.get(
    "/{book_id}",
    response_model=BookDetail,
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
    response_model=BookDetail,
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
    preconditions: WritePreconditions,
    request: Request,
    response: Response,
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
    await preconditions.check(db, book, lambda: _load_detail(db, book, user))
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(book, field, value)
    await db.commit()
    await db.refresh(book)
    detail = await _load_detail(db, book, user)
    set_updated_validators(request, response, detail)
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
    book_id: uuid.UUID,
    params: Pagination,
    ordering: list[Any],
    search: SearchFilter,
    content_model: Any,
    join_model: Any,
    join_fk: InstrumentedAttribute[Any],
    summary_cls: type[Any],
) -> PaginatedResultset[Any]:
    """List a book's content of one resource type, paged and filtered."""
    stmt = (
        select(content_model)
        .join(join_model, join_fk == content_model.id)
        .where(join_model.book_id == book_id)
    )
    if search.where is not None:
        stmt = stmt.where(search.where)
    total, rows = await fetch_page(
        db,
        stmt,
        ordering=[*search.order_priority, *ordering],
        params=params,
    )
    return paginate(
        data=[summary_cls.model_validate(row) for row in rows],
        total=total,
        params=params,
        links=build_links(request, total, params.offset, params.limit),
    )


async def _add_content(
    db: DbSession,
    book_id: uuid.UUID,
    content_model: Any,
    join_model: Any,
    join_fk: InstrumentedAttribute[Any],
    content_id: uuid.UUID,
    resource: str,
) -> bool:
    """Add a content row to a book (idempotent); 404 if content is missing.

    Args:
        db: The request's database session.
        book_id: The book to add the content to.
        content_model: The content's model (``Monster``, ``Spell``, ...).
        join_model: The book-to-content join model.
        join_fk: The join model's foreign key to the content.
        content_id: The content to add.
        resource: The content's name for a 404 (``"monster"``, ...).

    Returns:
        True if this call created the link, False if it already existed.
    """
    get_or_404(
        await db.get(content_model, content_id),
        resource=resource,
        identifier=str(content_id),
    )
    existing = await db.scalar(
        select(join_model).where(
            join_model.book_id == book_id, join_fk == content_id
        )
    )
    if existing is not None:
        return False
    db.add(join_model(book_id=book_id, **{join_fk.key: content_id}))
    await db.commit()
    return True


async def _assert_content_linked(
    db: DbSession,
    book_id: uuid.UUID,
    join_model: Any,
    join_fk: InstrumentedAttribute[Any],
    content_id: uuid.UUID,
    resource: str,
) -> None:
    """404 unless the content is in the book (a link's GET)."""
    get_or_404(
        await db.scalar(
            select(join_model).where(
                join_model.book_id == book_id, join_fk == content_id
            )
        ),
        resource=resource,
        identifier=str(content_id),
    )


async def _remove_content(
    db: DbSession,
    book_id: uuid.UUID,
    join_model: Any,
    join_fk: InstrumentedAttribute[Any],
    content_id: uuid.UUID,
) -> None:
    """Remove a content row from a book (idempotent)."""
    existing = await db.scalar(
        select(join_model).where(
            join_model.book_id == book_id, join_fk == content_id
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
    response_model=PaginatedResultset[MonsterSummary],
    summary="List a book's monsters",
    responses=_NOT_FOUND,
)
async def list_book_monsters(
    book_id: uuid.UUID,
    request: Request,
    db: DbSession,
    user: CurrentUser,
    params: Pagination,
    ordering: BookMonsterOrdering,
    search: BookMonsterSearch,
) -> PaginatedResultset[MonsterSummary]:
    """List the monsters in a readable book."""
    await get_readable_book(db, book_id, user)
    return await _list_content(
        request,
        db,
        book_id,
        params,
        ordering,
        search,
        Monster,
        BookMonster,
        BookMonster.monster_id,
        MonsterSummary,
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
    db: DbSession,
    user: CurrentUser,
) -> None:
    """204 if the monster is in a book you can read, else 404.

    A link has no content of its own, so a found link answers 204.
    """
    await get_readable_book(db, book_id, user)
    await _assert_content_linked(
        db, book_id, BookMonster, BookMonster.monster_id, monster_id, "monster"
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
        db,
        book.id,
        Monster,
        BookMonster,
        BookMonster.monster_id,
        monster_id,
        "monster",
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
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Remove a monster from a book the user owns (idempotent)."""
    book = await get_writable_book(db, book_id, user)
    await _remove_content(
        db, book.id, BookMonster, BookMonster.monster_id, monster_id
    )


@router.get(
    "/{book_id}/spells",
    response_model=PaginatedResultset[SpellSummary],
    summary="List a book's spells",
    responses=_NOT_FOUND,
)
async def list_book_spells(
    book_id: uuid.UUID,
    request: Request,
    db: DbSession,
    user: CurrentUser,
    params: Pagination,
    ordering: BookSpellOrdering,
    search: BookSpellSearch,
) -> PaginatedResultset[SpellSummary]:
    """List the spells in a readable book."""
    await get_readable_book(db, book_id, user)
    return await _list_content(
        request,
        db,
        book_id,
        params,
        ordering,
        search,
        Spell,
        BookSpell,
        BookSpell.spell_id,
        SpellSummary,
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
    db: DbSession,
    user: CurrentUser,
) -> None:
    """204 if the spell is in a book you can read, else 404.

    A link has no content of its own, so a found link answers 204.
    """
    await get_readable_book(db, book_id, user)
    await _assert_content_linked(
        db, book_id, BookSpell, BookSpell.spell_id, spell_id, "spell"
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
        db, book.id, Spell, BookSpell, BookSpell.spell_id, spell_id, "spell"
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
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Remove a spell from a book the user owns (idempotent)."""
    book = await get_writable_book(db, book_id, user)
    await _remove_content(db, book.id, BookSpell, BookSpell.spell_id, spell_id)


@router.get(
    "/{book_id}/items",
    response_model=PaginatedResultset[ItemSummary],
    summary="List a book's items",
    responses=_NOT_FOUND,
)
async def list_book_items(
    book_id: uuid.UUID,
    request: Request,
    db: DbSession,
    user: CurrentUser,
    params: Pagination,
    ordering: BookItemOrdering,
    search: BookItemSearch,
) -> PaginatedResultset[ItemSummary]:
    """List the items in a readable book."""
    await get_readable_book(db, book_id, user)
    return await _list_content(
        request,
        db,
        book_id,
        params,
        ordering,
        search,
        Item,
        BookItem,
        BookItem.item_id,
        ItemSummary,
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
    db: DbSession,
    user: CurrentUser,
) -> None:
    """204 if the item is in a book you can read, else 404.

    A link has no content of its own, so a found link answers 204.
    """
    await get_readable_book(db, book_id, user)
    await _assert_content_linked(
        db, book_id, BookItem, BookItem.item_id, item_id, "item"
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
        db, book.id, Item, BookItem, BookItem.item_id, item_id, "item"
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
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Remove an item from a book the user owns (idempotent)."""
    book = await get_writable_book(db, book_id, user)
    await _remove_content(db, book.id, BookItem, BookItem.item_id, item_id)
