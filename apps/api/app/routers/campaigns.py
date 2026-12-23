"""Campaign endpoints -- owned collections that share books with members.

CRUD for user-owned campaigns, the books a campaign shares, and its
membership: inviting users by handle, listing/revoking pending invites, and
the member roster. Reads are owner-or-member; writes (enabling a book,
managing invites, removing members) are owner-only, except that a member may
remove themselves. Access goes through ``app.authz`` -- endpoints never
hand-roll checks. Members read the *content* of a campaign's enabled books
through the existing book/content endpoints, which honor the campaign read
branch (ADR 0011, ADR 0014). The invitee's side of invites (accept/decline)
lives in ``app.routers.campaign_invites``.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

from fastapi import APIRouter, Body, Depends, Request, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.auth.dependencies import CurrentUser, require_csrf
from app.authz import (
    authorize_member_removal,
    get_own_invite,
    get_readable_campaign,
    get_writable_book,
    get_writable_campaign,
    readable_campaigns_predicate,
)
from app.config import settings
from app.db import DbSession
from app.dependencies import (
    Exchange,
    Listing,
    SearchFilter,
    ordering_dep,
    search_dep,
)
from app.exceptions import AppError, get_or_404
from app.merge_patch import (
    MERGE_PATCH,
    UNSUPPORTED_PATCH_RESPONSE,
    require_merge_patch,
)
from app.models import (
    Book,
    Campaign,
    CampaignBook,
    CampaignInvite,
    CampaignMember,
    User,
)
from app.preconditions import (
    PATCHED_RESPONSE,
    PRECONDITION_FAILED_RESPONSE,
    ConditionalWrite,
    WritePreconditions,
)
from app.rate_limit import enforce_campaign_invite_rate_limit
from app.schemas.auth import Author
from app.schemas.books import BookSummary
from app.schemas.campaigns import (
    CampaignCreate,
    CampaignDetail,
    CampaignInviteCreate,
    CampaignInviteSummary,
    CampaignMemberCreate,
    CampaignMemberSummary,
    CampaignSummary,
    CampaignUpdate,
)
from app.schemas.errors import ErrorResponse
from app.schemas.pagination import PaginatedResultset
from app.utils import (
    CREATED_RESPONSE,
    build_links,
    fetch_page,
    owner_handles,
    paginate,
    set_created_location,
)

router = APIRouter(prefix="/campaigns", tags=["Campaigns"])

_CAMPAIGN_ORDERING = ordering_dep(
    {
        "name": Campaign.name,
        "created_at": Campaign.created_at,
        "updated_at": Campaign.updated_at,
    },
    default="name:asc",
)
CampaignOrdering = Annotated[list[Any], Depends(_CAMPAIGN_ORDERING)]
_CAMPAIGN_SEARCH = search_dep([Campaign.name, Campaign.description])
CampaignSearch = Annotated[SearchFilter, Depends(_CAMPAIGN_SEARCH)]

_CAMPAIGN_BOOK_ORDERING = ordering_dep({"name": Book.name}, default="name:asc")
CampaignBookOrdering = Annotated[list[Any], Depends(_CAMPAIGN_BOOK_ORDERING)]
_CAMPAIGN_BOOK_SEARCH = search_dep([Book.name, Book.description])
CampaignBookSearch = Annotated[SearchFilter, Depends(_CAMPAIGN_BOOK_SEARCH)]


@dataclass(frozen=True)
class CampaignListing(Listing):
    """Paging, ordering, and search for the list of campaigns."""

    ordering: CampaignOrdering
    search: CampaignSearch


@dataclass(frozen=True)
class CampaignBookListing(Listing):
    """Paging, ordering, and search for a campaign's books."""

    ordering: CampaignBookOrdering
    search: CampaignBookSearch


_NOT_FOUND: dict[int | str, dict[str, Any]] = {
    status.HTTP_404_NOT_FOUND: {
        "model": ErrorResponse,
        "description": "Campaign not found",
    },
}
_FORBIDDEN_OR_NOT_FOUND: dict[int | str, dict[str, Any]] = {
    status.HTTP_403_FORBIDDEN: {
        "model": ErrorResponse,
        "description": "Not the campaign's owner",
    },
    **_NOT_FOUND,
}
_INVITE_CREATE_RESPONSES: dict[int | str, dict[str, Any]] = {
    **CREATED_RESPONSE,
    status.HTTP_400_BAD_REQUEST: {
        "model": ErrorResponse,
        "description": "Cannot invite yourself",
    },
    status.HTTP_403_FORBIDDEN: {
        "model": ErrorResponse,
        "description": "Not the campaign's owner",
    },
    status.HTTP_404_NOT_FOUND: {
        "model": ErrorResponse,
        "description": "Campaign or user not found",
    },
    status.HTTP_409_CONFLICT: {
        "model": ErrorResponse,
        "description": "That user is already a member or already invited",
    },
    status.HTTP_429_TOO_MANY_REQUESTS: {
        "model": ErrorResponse,
        "description": "Too many invites",
    },
}


async def _owner_handles(
    db: DbSession, campaigns: Sequence[Campaign]
) -> dict[uuid.UUID, str]:
    """Map each campaign's owner id to its public handle, batched."""
    owner_ids = {c.owner_id for c in campaigns}
    if not owner_ids:
        return {}
    rows = await db.execute(
        select(User.id, User.username).where(User.id.in_(owner_ids))
    )
    return {owner_id: username for owner_id, username in rows}


async def _owner_handle(db: DbSession, owner_id: uuid.UUID) -> str:
    """Return the owner's public handle (owner_id is a non-null FK)."""
    handle = await db.scalar(select(User.username).where(User.id == owner_id))
    return handle or ""


def _summary(
    campaign: Campaign, owner_handle: str, user: User
) -> CampaignSummary:
    """Project a campaign to its summary with the viewer's role."""
    role = "owner" if campaign.owner_id == user.id else "member"
    return CampaignSummary(
        id=campaign.id,
        name=campaign.name,
        description=campaign.description,
        owner=Author(username=owner_handle),
        role=role,
        created_at=campaign.created_at,
        updated_at=campaign.updated_at,
    )


def _detail(
    campaign: Campaign,
    owner_handle: str,
    user: User,
    *,
    counts: tuple[int, int],
) -> CampaignDetail:
    """Project a campaign to its detail view with member + book counts."""
    members, books = counts
    return CampaignDetail(
        **_summary(campaign, owner_handle, user).model_dump(),
        member_count=members,
        book_count=books,
    )


async def _owned_detail(
    db: DbSession, campaign: Campaign, owner: User
) -> CampaignDetail:
    """Build the detail view a GET returns to the campaign's owner."""
    return _detail(
        campaign, owner.username, owner, counts=await _counts(db, campaign.id)
    )


async def _counts(db: DbSession, campaign_id: uuid.UUID) -> tuple[int, int]:
    """Return the (member, enabled-book) counts for a campaign."""
    counts: list[int] = []
    for join in (CampaignMember, CampaignBook):
        total = await db.scalar(
            select(func.count())
            .select_from(join)
            .where(join.campaign_id == campaign_id)
        )
        counts.append(total or 0)
    return counts[0], counts[1]


@router.get(
    "",
    response_model=PaginatedResultset[CampaignSummary],
    summary="List campaigns",
)
async def list_campaigns(
    *,
    request: Request,
    db: DbSession,
    user: CurrentUser,
    listing: Annotated[CampaignListing, Depends()],
) -> PaginatedResultset[CampaignSummary]:
    """List the campaigns the user owns or is a member of."""
    stmt = select(Campaign).where(readable_campaigns_predicate(user))
    if listing.search.where is not None:
        stmt = stmt.where(listing.search.where)
    total, rows = await fetch_page(
        db,
        stmt,
        ordering=[*listing.search.order_priority, *listing.ordering],
        params=listing.params,
    )
    handles = await _owner_handles(db, rows)
    return paginate(
        data=[_summary(c, handles[c.owner_id], user) for c in rows],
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
    response_model=CampaignDetail,
    status_code=status.HTTP_201_CREATED,
    summary="Create a campaign",
    dependencies=[Depends(require_csrf)],
    responses=CREATED_RESPONSE,
)
async def create_campaign(
    payload: CampaignCreate,
    *,
    request: Request,
    response: Response,
    db: DbSession,
    user: CurrentUser,
) -> CampaignDetail:
    """Create a new campaign owned by the current user.

    The new campaign's path is in `Location`.
    """
    campaign = Campaign(
        owner_id=user.id, name=payload.name, description=payload.description
    )
    db.add(campaign)
    await db.flush()
    await db.refresh(campaign)
    await db.commit()
    set_created_location(
        request, response, "get_campaign", campaign_id=campaign.id
    )
    return _detail(campaign, user.username, user, counts=(0, 0))


@router.get(
    "/{campaign_id}",
    response_model=CampaignDetail,
    summary="Get a campaign",
    responses=_NOT_FOUND,
)
async def get_campaign(
    campaign_id: uuid.UUID, db: DbSession, user: CurrentUser
) -> CampaignDetail:
    """Get a campaign the user owns or is a member of, with its counts."""
    campaign = await get_readable_campaign(db, campaign_id, user)
    handle = await _owner_handle(db, campaign.owner_id)
    return _detail(
        campaign, handle, user, counts=await _counts(db, campaign_id)
    )


@router.patch(
    "/{campaign_id}",
    response_model=CampaignDetail,
    summary="Update a campaign",
    dependencies=[Depends(require_csrf), Depends(require_merge_patch())],
    responses={
        **PATCHED_RESPONSE,
        **_FORBIDDEN_OR_NOT_FOUND,
        **UNSUPPORTED_PATCH_RESPONSE,
        **PRECONDITION_FAILED_RESPONSE,
    },
)
async def update_campaign(
    campaign_id: uuid.UUID,
    payload: Annotated[CampaignUpdate, Body(media_type=MERGE_PATCH)],
    *,
    write: Annotated[ConditionalWrite, Depends()],
    db: DbSession,
    user: CurrentUser,
) -> CampaignDetail:
    """Update a campaign's name and/or description with a JSON Merge Patch.

    Owner-only. Send `application/merge-patch+json`: a member left out is
    unchanged, `description: null` clears it, and `name: null` or a member
    the campaign does not have is a 422. Send the campaign's `ETag` in
    `If-Match` to update only the version you loaded; the response carries
    the new one.
    """
    campaign = await get_writable_campaign(db, campaign_id, user)
    await write.preconditions.check(
        db, campaign, lambda: _owned_detail(db, campaign, user)
    )
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(campaign, field, value)
    await db.commit()
    await db.refresh(campaign)
    detail = await _owned_detail(db, campaign, user)
    write.send_validators(detail)
    return detail


@router.delete(
    "/{campaign_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a campaign",
    dependencies=[Depends(require_csrf)],
    responses={**_FORBIDDEN_OR_NOT_FOUND, **PRECONDITION_FAILED_RESPONSE},
)
async def delete_campaign(
    campaign_id: uuid.UUID,
    *,
    preconditions: WritePreconditions,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Delete a campaign (owner-only).

    Its membership and enabled-book links cascade; the books themselves and
    their owned content are untouched. Send the campaign's `ETag` in
    `If-Match` to delete only the version you loaded.
    """
    campaign = await get_writable_campaign(db, campaign_id, user)
    await preconditions.check(
        db, campaign, lambda: _owned_detail(db, campaign, user)
    )
    await db.delete(campaign)
    await db.commit()


@router.get(
    "/{campaign_id}/books",
    response_model=PaginatedResultset[BookSummary],
    summary="List a campaign's enabled books",
    responses=_NOT_FOUND,
)
async def list_campaign_books(
    campaign_id: uuid.UUID,
    *,
    request: Request,
    db: DbSession,
    user: CurrentUser,
    listing: Annotated[CampaignBookListing, Depends()],
) -> PaginatedResultset[BookSummary]:
    """List the books enabled on a campaign the user can read."""
    await get_readable_campaign(db, campaign_id, user)
    stmt = (
        select(Book)
        .join(CampaignBook, CampaignBook.book_id == Book.id)
        .where(CampaignBook.campaign_id == campaign_id)
    )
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


@router.get(
    "/{campaign_id}/books/{book_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Check whether a book is enabled on a campaign",
    responses=_NOT_FOUND,
)
async def get_campaign_book(
    campaign_id: uuid.UUID,
    book_id: uuid.UUID,
    *,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """204 if the book is enabled on a campaign you can read, else 404.

    A link has no content of its own, so a found link answers 204.
    """
    await get_readable_campaign(db, campaign_id, user)
    get_or_404(
        await db.scalar(
            select(CampaignBook).where(
                CampaignBook.campaign_id == campaign_id,
                CampaignBook.book_id == book_id,
            )
        ),
        resource="campaign book",
        identifier=str(book_id),
    )


@router.put(
    "/{campaign_id}/books/{book_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Enable a book on a campaign",
    dependencies=[Depends(require_csrf)],
    responses={
        status.HTTP_201_CREATED: {
            "description": "The book was enabled",
            "headers": {
                "Location": {
                    "description": "The link this request created: its own "
                    "path, since a PUT creates its target.",
                    "schema": {"type": "string"},
                },
            },
        },
        status.HTTP_204_NO_CONTENT: {"description": "Already enabled"},
        **_FORBIDDEN_OR_NOT_FOUND,
    },
)
async def enable_book(
    campaign_id: uuid.UUID,
    book_id: uuid.UUID,
    *,
    request: Request,
    db: DbSession,
    user: CurrentUser,
) -> Response:
    """Enable a book you own on a campaign you own (idempotent).

    201 when this enables the book, 204 when it was already enabled.

    Sharing flows owner-to-members, so you may only enable books you own: a
    book merely shared *to* you through another campaign is not re-shareable.
    ``get_writable_book`` enforces owner-only (404 if you can't read it, 403
    if you can read but do not own it).
    """
    campaign = await get_writable_campaign(db, campaign_id, user)
    book = await get_writable_book(db, book_id, user)
    existing = await db.scalar(
        select(CampaignBook).where(
            CampaignBook.campaign_id == campaign.id,
            CampaignBook.book_id == book.id,
        )
    )
    if existing is not None:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    db.add(CampaignBook(campaign_id=campaign.id, book_id=book.id))
    await db.commit()
    # no content, so no Content-Location; the link is the PUT's own target
    return Response(
        status_code=status.HTTP_201_CREATED,
        headers={"Location": request.url.path},
    )


@router.delete(
    "/{campaign_id}/books/{book_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Disable a book on a campaign",
    dependencies=[Depends(require_csrf)],
    responses=_FORBIDDEN_OR_NOT_FOUND,
)
async def disable_book(
    campaign_id: uuid.UUID,
    book_id: uuid.UUID,
    *,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Disable a book on a campaign you own (idempotent)."""
    campaign = await get_writable_campaign(db, campaign_id, user)
    existing = await db.scalar(
        select(CampaignBook).where(
            CampaignBook.campaign_id == campaign.id,
            CampaignBook.book_id == book_id,
        )
    )
    if existing is not None:
        await db.delete(existing)
        await db.commit()


# ── Membership: invites + roster ─────────────────────────────────────────────


def _cannot_invite_self() -> AppError:
    """Build the 400 for a campaign owner inviting themselves."""
    return AppError(
        status=status.HTTP_400_BAD_REQUEST,
        developer_message="A campaign owner cannot invite themselves.",
        user_message="You cannot invite yourself to your own campaign.",
        error_code="CANNOT_INVITE_SELF",
    )


def _already_member() -> AppError:
    """Build the 409 for inviting a user who already belongs to the campaign."""
    return AppError(
        status=status.HTTP_409_CONFLICT,
        developer_message="The user is already a member of the campaign.",
        user_message="That user is already a member of this campaign.",
        error_code="ALREADY_MEMBER",
    )


def _already_invited() -> AppError:
    """Build the 409 for a user who already has a pending invite."""
    return AppError(
        status=status.HTTP_409_CONFLICT,
        developer_message="The user already has a pending invite.",
        user_message="That user has already been invited.",
        error_code="ALREADY_INVITED",
    )


def _invite_schema(
    invite: CampaignInvite, invitee_handle: str
) -> CampaignInviteSummary:
    """Project an invite to its owner-facing schema (invitee handle only)."""
    return CampaignInviteSummary(
        id=invite.id,
        campaign_id=invite.campaign_id,
        invitee=Author(username=invitee_handle),
        expires_at=invite.expires_at,
        created_at=invite.created_at,
    )


@router.post(
    "/{campaign_id}/invites",
    response_model=CampaignInviteSummary,
    status_code=status.HTTP_201_CREATED,
    summary="Invite a user to a campaign",
    dependencies=[
        Depends(require_csrf),
        Depends(enforce_campaign_invite_rate_limit),
    ],
    responses=_INVITE_CREATE_RESPONSES,
)
async def invite_member(
    campaign_id: uuid.UUID,
    payload: CampaignInviteCreate,
    *,
    exchange: Annotated[Exchange, Depends()],
    db: DbSession,
    user: CurrentUser,
) -> CampaignInviteSummary:
    """Invite a user to a campaign by their public handle (owner-only).

    Invites go by handle, never email, so this never reveals which private
    addresses are registered. An unknown handle is 404; inviting yourself, an
    existing member, or an already-invited handle is rejected. The invite
    grants nothing until the invitee accepts it. Its path, readable by the
    owner and the invitee, is in `Location`.
    """
    campaign = await get_writable_campaign(db, campaign_id, user)
    invitee = get_or_404(
        await db.scalar(select(User).where(User.username == payload.handle)),
        resource="user",
        identifier=payload.handle,
    )
    if invitee.id == campaign.owner_id:
        raise _cannot_invite_self()
    already = await db.scalar(
        select(CampaignMember).where(
            CampaignMember.campaign_id == campaign.id,
            CampaignMember.user_id == invitee.id,
        )
    )
    if already is not None:
        raise _already_member()

    now = datetime.now(UTC)
    expires_at = now + timedelta(seconds=settings.campaign_invite_ttl_seconds)
    existing = await db.scalar(
        select(CampaignInvite).where(
            CampaignInvite.campaign_id == campaign.id,
            CampaignInvite.invitee_user_id == invitee.id,
        )
    )
    if existing is not None:
        if existing.expires_at > now:
            raise _already_invited()
        # a lapsed invite still holds the unique slot -> refresh it rather
        # than block re-inviting the same user
        existing.expires_at = expires_at
        invite = existing
    else:
        invite = CampaignInvite(
            campaign_id=campaign.id,
            invitee_user_id=invitee.id,
            expires_at=expires_at,
        )
        db.add(invite)
    try:
        await db.flush()
    except IntegrityError as exc:  # a concurrent invite won the unique slot
        await db.rollback()
        raise _already_invited() from exc
    await db.refresh(invite)
    await db.commit()
    set_created_location(
        exchange.request, exchange.response, "get_invite", invite_id=invite.id
    )
    return _invite_schema(invite, invitee.username)


@router.get(
    "/{campaign_id}/invites",
    response_model=list[CampaignInviteSummary],
    summary="List a campaign's pending invites",
    responses=_FORBIDDEN_OR_NOT_FOUND,
)
async def list_invites(
    campaign_id: uuid.UUID, db: DbSession, user: CurrentUser
) -> list[CampaignInviteSummary]:
    """List a campaign's pending, unexpired invites (owner-only)."""
    campaign = await get_writable_campaign(db, campaign_id, user)
    rows = await db.execute(
        select(CampaignInvite, User.username)
        .join(User, User.id == CampaignInvite.invitee_user_id)
        .where(
            CampaignInvite.campaign_id == campaign.id,
            CampaignInvite.expires_at > datetime.now(UTC),
        )
        .order_by(User.username.asc())
    )
    return [_invite_schema(invite, handle) for invite, handle in rows]


@router.get(
    "/{campaign_id}/members",
    response_model=list[CampaignMemberSummary],
    summary="List a campaign's members",
    responses=_NOT_FOUND,
)
async def list_members(
    campaign_id: uuid.UUID, db: DbSession, user: CurrentUser
) -> list[CampaignMemberSummary]:
    """List the members of a campaign you can read (owner or member).

    The roster carries public handles only. The owner is not a membership
    row, so they are not listed here.
    """
    await get_readable_campaign(db, campaign_id, user)
    rows = await db.execute(
        select(User.username, CampaignMember.created_at)
        .join(User, User.id == CampaignMember.user_id)
        .where(CampaignMember.campaign_id == campaign_id)
        .order_by(User.username.asc())
    )
    return [
        CampaignMemberSummary(user=Author(username=handle), joined_at=joined)
        for handle, joined in rows
    ]


@router.post(
    "/{campaign_id}/members",
    response_model=CampaignMemberSummary,
    status_code=status.HTTP_201_CREATED,
    summary="Join a campaign with an invite",
    dependencies=[Depends(require_csrf)],
    responses={
        **CREATED_RESPONSE,
        status.HTTP_404_NOT_FOUND: {
            "model": ErrorResponse,
            "description": "Invite not found, expired, or not yours",
        },
    },
)
async def join_campaign(
    campaign_id: uuid.UUID,
    payload: CampaignMemberCreate,
    *,
    exchange: Annotated[Exchange, Depends()],
    db: DbSession,
    user: CurrentUser,
) -> CampaignMemberSummary:
    """Accept an invite addressed to you, becoming a member of the campaign.

    Creates the membership (granting read access to the campaign's enabled
    books) and consumes the invite, atomically. The new membership's path is
    in `Location`. An invite that is unknown, expired, addressed to someone
    else, or for another campaign is a 404, so this never confirms that a
    campaign or an invite exists.
    """
    invite = await get_own_invite(db, payload.invite_id, user)
    if invite.campaign_id != campaign_id:
        get_or_404(None, resource="invite", identifier=str(payload.invite_id))
    membership = await db.scalar(
        select(CampaignMember).where(
            CampaignMember.campaign_id == campaign_id,
            CampaignMember.user_id == user.id,
        )
    )
    if membership is None:
        membership = CampaignMember(campaign_id=campaign_id, user_id=user.id)
        db.add(membership)
        await db.flush()
        await db.refresh(membership)
        set_created_location(
            exchange.request,
            exchange.response,
            "get_member",
            campaign_id=campaign_id,
            handle=user.username,
        )
    else:
        # already a member: the invite is spent, but nothing new exists
        exchange.response.status_code = status.HTTP_200_OK
        exchange.response.headers["Content-Location"] = str(
            exchange.request.app.url_path_for(
                "get_member", campaign_id=str(campaign_id), handle=user.username
            )
        )
    await db.delete(invite)
    await db.commit()
    return CampaignMemberSummary(
        user=Author(username=user.username), joined_at=membership.created_at
    )


@router.get(
    "/{campaign_id}/members/{handle}",
    response_model=CampaignMemberSummary,
    summary="Get a campaign member",
    responses=_NOT_FOUND,
)
async def get_member(
    campaign_id: uuid.UUID, handle: str, *, db: DbSession, user: CurrentUser
) -> CampaignMemberSummary:
    """Get one member of a campaign you can read (owner or member).

    A handle that is not a member, or a campaign you cannot read, is a 404.
    """
    await get_readable_campaign(db, campaign_id, user)
    row = await db.execute(
        select(User.username, CampaignMember.created_at)
        .join(User, User.id == CampaignMember.user_id)
        .where(
            CampaignMember.campaign_id == campaign_id,
            User.username == handle,
        )
    )
    member = get_or_404(row.first(), resource="member", identifier=handle)
    return CampaignMemberSummary(
        user=Author(username=member.username), joined_at=member.created_at
    )


@router.delete(
    "/{campaign_id}/members/{handle}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a member, or leave a campaign",
    dependencies=[Depends(require_csrf)],
    responses=_FORBIDDEN_OR_NOT_FOUND,
)
async def remove_member(
    campaign_id: uuid.UUID,
    handle: str,
    *,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Remove a member from a campaign, or leave one (idempotent).

    Members are addressed by their public handle. The owner may remove any
    member; a member may remove only themselves. Removing a member revokes the
    read access their membership granted. Removing a non-member (or an unknown
    handle) is a no-op.
    """
    await authorize_member_removal(
        db, campaign_id, target_handle=handle, user=user
    )
    existing = await db.scalar(
        select(CampaignMember)
        .join(User, User.id == CampaignMember.user_id)
        .where(
            CampaignMember.campaign_id == campaign_id,
            User.username == handle,
        )
    )
    if existing is not None:
        await db.delete(existing)
        await db.commit()
