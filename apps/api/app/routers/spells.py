"""Spell list and detail endpoints."""

import uuid
from dataclasses import dataclass
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy import select

from app.auth.dependencies import OptionalCurrentUser
from app.authz import (
    BookLink,
    assert_books_readable,
    attach_book_memberships,
    book_memberships_for,
)
from app.db import DbSession
from app.dependencies import (
    INCLUDE_BOOK_MEMBERSHIPS,
    EditionQuery,
    Include,
    Listing,
    SearchFilter,
    SourceNamespace,
    ordering_dep,
    search_dep,
)
from app.editions import DEFAULT_EDITION, EDITIONS
from app.exceptions import get_or_404
from app.models import BookSpell, Spell
from app.schemas.errors import ErrorResponse
from app.schemas.pagination import PaginatedResultset
from app.schemas.spells import SpellDetail, SpellSummary
from app.utils import build_links, fetch_page, paginate

router = APIRouter(prefix="/spells", tags=["Spells"])

_SPELL_ORDERING = ordering_dep(
    {
        "level": Spell.level,
        "name": Spell.name,
        "school": Spell.school,
    },
    default="level:asc,name:asc",
)
SpellOrdering = Annotated[list[Any], Depends(_SPELL_ORDERING)]

_SPELL_SEARCH = search_dep([Spell.name])
SpellSearch = Annotated[SearchFilter, Depends(_SPELL_SEARCH)]

MAX_SPELL_LEVEL = 9


@dataclass(frozen=True)
class SpellFilters:
    """The filters a list of spells takes, beside its search."""

    edition: EditionQuery = DEFAULT_EDITION
    school: Annotated[
        str | None,
        Query(description="Exact match on spell school (e.g. 'evocation')."),
    ] = None
    level_min: Annotated[
        int | None,
        Query(
            ge=0,
            le=MAX_SPELL_LEVEL,
            description="Inclusive minimum spell level (0-9).",
        ),
    ] = None
    level_max: Annotated[
        int | None,
        Query(
            ge=0,
            le=MAX_SPELL_LEVEL,
            description="Inclusive maximum spell level (0-9).",
        ),
    ] = None
    book: Annotated[
        list[uuid.UUID] | None,
        Query(
            description=(
                "Filter to spells in any of these books (repeat for "
                "multiple). Each must be a book you can read, else 404."
            ),
        ),
    ] = None


@dataclass(frozen=True)
class SpellListing(Listing):
    """Paging, ordering, search, and expansions for a list of spells."""

    ordering: SpellOrdering
    search: SpellSearch
    include: Include


_BOOK_LINK = BookLink(model=BookSpell, key=BookSpell.spell_id)


@router.get(
    "",
    response_model=PaginatedResultset[SpellSummary],
    summary="List spells",
    responses={
        status.HTTP_422_UNPROCESSABLE_CONTENT: {
            "model": ErrorResponse,
            "description": "Validation error",
        },
    },
)
async def list_spells(
    *,
    filters: Annotated[SpellFilters, Depends()],
    request: Request,
    session: DbSession,
    user: OptionalCurrentUser,
    listing: Annotated[SpellListing, Depends()],
) -> PaginatedResultset[SpellSummary]:
    """List one SRD edition's spells, with school, level, and book filters."""
    stmt = select(Spell).where(
        Spell.source_namespace == EDITIONS[filters.edition].namespace
    )

    if listing.search.where is not None:
        stmt = stmt.where(listing.search.where)
    if filters.school:
        stmt = stmt.where(Spell.school == filters.school)
    if filters.level_min is not None:
        stmt = stmt.where(Spell.level >= filters.level_min)
    if filters.level_max is not None:
        stmt = stmt.where(Spell.level <= filters.level_max)
    if filters.book:
        await assert_books_readable(session, filters.book, user)
        stmt = stmt.where(
            Spell.id.in_(
                select(BookSpell.spell_id).where(
                    BookSpell.book_id.in_(filters.book)
                )
            )
        )

    total, rows = await fetch_page(
        session,
        stmt,
        ordering=[*listing.search.order_priority, *listing.ordering],
        params=listing.params,
    )
    data = [SpellSummary.model_validate(row) for row in rows]
    if INCLUDE_BOOK_MEMBERSHIPS in listing.include and user is not None:
        await attach_book_memberships(
            session, user, rows=rows, summaries=data, link=_BOOK_LINK
        )
    return paginate(
        data=data,
        total=total,
        params=listing.params,
        links=build_links(
            request,
            total,
            offset=listing.params.offset,
            limit=listing.params.limit,
        ),
    )


@router.get(
    "/{slug}",
    response_model=SpellDetail,
    summary="Get spell",
    responses={
        status.HTTP_422_UNPROCESSABLE_CONTENT: {
            "model": ErrorResponse,
            "description": "Validation error (e.g. both edition and namespace)",
        },
        status.HTTP_404_NOT_FOUND: {
            "model": ErrorResponse,
            "description": "Spell not found",
        },
    },
)
async def get_spell(
    slug: str,
    *,
    session: DbSession,
    user: OptionalCurrentUser,
    include: Include,
    namespace: SourceNamespace,
) -> SpellDetail:
    """Get a single spell by slug, from an SRD edition or homebrew."""
    result = await session.scalar(
        select(Spell).where(
            Spell.slug == slug,
            Spell.source_namespace == namespace,
        )
    )
    spell = get_or_404(
        result, resource="spell", identifier=f"{namespace}:{slug}"
    )
    detail = SpellDetail.model_validate(spell)
    if INCLUDE_BOOK_MEMBERSHIPS in include and user is not None:
        memberships = await book_memberships_for(
            session, user, [spell.id], link=_BOOK_LINK
        )
        detail.book_memberships = memberships.get(spell.id, [])
    return detail
