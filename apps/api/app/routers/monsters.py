"""Monster list and detail endpoints."""

import uuid
from dataclasses import dataclass
from decimal import Decimal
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
from app.models import BookMonster, Monster
from app.schemas.errors import ErrorResponse
from app.schemas.monsters import MonsterDetail, MonsterSummary
from app.schemas.pagination import PaginatedResultset
from app.utils import build_links, fetch_page, paginate

router = APIRouter(prefix="/monsters", tags=["Monsters"])

_MONSTER_ORDERING = ordering_dep(
    {
        "challenge_rating": Monster.challenge_rating,
        "monster_type": Monster.monster_type,
        "name": Monster.name,
    },
    default="challenge_rating:asc,name:asc",
)
MonsterOrdering = Annotated[list[Any], Depends(_MONSTER_ORDERING)]

_MONSTER_SEARCH = search_dep([Monster.name, Monster.monster_type])
MonsterSearch = Annotated[SearchFilter, Depends(_MONSTER_SEARCH)]


@dataclass(frozen=True)
class MonsterFilters:
    """The filters a list of monsters takes, beside its search."""

    edition: EditionQuery = DEFAULT_EDITION
    monster_type: Annotated[
        str | None,
        Query(
            alias="type",
            description="Exact match on monster type (e.g. 'undead').",
        ),
    ] = None
    cr_min: Annotated[
        Decimal | None,
        Query(ge=0, description="Inclusive minimum challenge rating."),
    ] = None
    cr_max: Annotated[
        Decimal | None,
        Query(ge=0, description="Inclusive maximum challenge rating."),
    ] = None
    book: Annotated[
        list[uuid.UUID] | None,
        Query(
            description=(
                "Filter to monsters in any of these books (repeat for "
                "multiple). Each must be a book you can read, else 404."
            ),
        ),
    ] = None


@dataclass(frozen=True)
class MonsterListing(Listing):
    """Paging, ordering, search, and expansions for a list of monsters."""

    ordering: MonsterOrdering
    search: MonsterSearch
    include: Include


_BOOK_LINK = BookLink(model=BookMonster, key=BookMonster.monster_id)


@router.get(
    "",
    response_model=PaginatedResultset[MonsterSummary],
    summary="List monsters",
    responses={
        status.HTTP_422_UNPROCESSABLE_CONTENT: {
            "model": ErrorResponse,
            "description": "Validation error",
        },
    },
)
async def list_monsters(
    *,
    filters: Annotated[MonsterFilters, Depends()],
    request: Request,
    session: DbSession,
    user: OptionalCurrentUser,
    listing: Annotated[MonsterListing, Depends()],
) -> PaginatedResultset[MonsterSummary]:
    """List one SRD edition's monsters, with type, CR, and book filters."""
    stmt = select(Monster).where(
        Monster.source_namespace == EDITIONS[filters.edition].namespace
    )

    if listing.search.where is not None:
        stmt = stmt.where(listing.search.where)
    if filters.monster_type:
        stmt = stmt.where(Monster.monster_type == filters.monster_type)
    if filters.cr_min is not None:
        stmt = stmt.where(Monster.challenge_rating >= filters.cr_min)
    if filters.cr_max is not None:
        stmt = stmt.where(Monster.challenge_rating <= filters.cr_max)
    if filters.book:
        await assert_books_readable(session, filters.book, user)
        stmt = stmt.where(
            Monster.id.in_(
                select(BookMonster.monster_id).where(
                    BookMonster.book_id.in_(filters.book)
                )
            )
        )

    total, rows = await fetch_page(
        session,
        stmt,
        ordering=[*listing.search.order_priority, *listing.ordering],
        params=listing.params,
    )
    data = [MonsterSummary.model_validate(row) for row in rows]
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
    response_model=MonsterDetail,
    summary="Get monster",
    responses={
        status.HTTP_422_UNPROCESSABLE_CONTENT: {
            "model": ErrorResponse,
            "description": "Validation error (e.g. both edition and namespace)",
        },
        status.HTTP_404_NOT_FOUND: {
            "model": ErrorResponse,
            "description": "Monster not found",
        },
    },
)
async def get_monster(
    slug: str,
    *,
    session: DbSession,
    user: OptionalCurrentUser,
    include: Include,
    namespace: SourceNamespace,
) -> MonsterDetail:
    """Get a single monster by slug, from an SRD edition or homebrew."""
    result = await session.scalar(
        select(Monster).where(
            Monster.slug == slug,
            Monster.source_namespace == namespace,
        )
    )
    monster = get_or_404(
        result, resource="monster", identifier=f"{namespace}:{slug}"
    )
    detail = MonsterDetail.model_validate(monster)
    if INCLUDE_BOOK_MEMBERSHIPS in include and user is not None:
        memberships = await book_memberships_for(
            session, user, [monster.id], link=_BOOK_LINK
        )
        detail.book_memberships = memberships.get(monster.id, [])
    return detail
