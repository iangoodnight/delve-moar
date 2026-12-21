"""Account self-service endpoints: export, deletion, credentials, preferences.

The signed-in user is the only actor here: every endpoint operates on their
own account, resolved through the ``get_current_user`` identity seam.
Deletion and credential changes additionally re-authenticate with the
current password, so a stolen session cannot by itself destroy or capture
the account. Preferences are low-stakes and need only the session and CSRF;
they are a resource of their own, read with GET and changed with a JSON
Merge Patch.
"""

import uuid
from collections import defaultdict
from datetime import UTC, datetime
from typing import Annotated

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Body,
    Depends,
    Request,
    Response,
    status,
)
from sqlalchemy import select

from app import mailer
from app.auth.cookies import clear_auth_cookies, set_auth_cookies
from app.auth.dependencies import CurrentUser, require_csrf
from app.auth.email_tokens import invalidate_tokens, issue_token
from app.auth.hashing import hash_password, verify_password
from app.auth.sessions import create_session, revoke_all_for_user
from app.config import settings
from app.db import DbSession
from app.exceptions import AppError
from app.merge_patch import (
    MERGE_PATCH,
    UNSUPPORTED_PATCH_RESPONSE,
    require_merge_patch,
)
from app.models import (
    Book,
    BookItem,
    BookMonster,
    BookSpell,
    Campaign,
    CampaignBook,
    CampaignInvite,
    CampaignMember,
    EmailTokenPurpose,
    User,
)
from app.preconditions import (
    PATCHED_RESPONSE,
    PRECONDITION_FAILED_RESPONSE,
    WritePreconditions,
    set_updated_validators,
)
from app.rate_limit import enforce_email_change_rate_limit
from app.schemas.account import (
    AccountDeleteRequest,
    AccountExport,
    AccountExportBook,
    AccountExportCampaign,
    AccountExportMembership,
    AccountExportReceivedInvite,
    AccountExportSentInvite,
    ChangeEmailRequest,
    ChangePasswordRequest,
)
from app.schemas.auth import Author, UserResponse
from app.schemas.campaigns import CampaignMemberSummary
from app.schemas.errors import ErrorResponse
from app.schemas.preferences import AccountPreferences, AccountPreferencesPatch

router = APIRouter(prefix="/account", tags=["Account"])


def _incorrect_password() -> AppError:
    """Build the 403 returned when the deletion re-auth password is wrong.

    A 403 (not 401) because the caller is authenticated; they simply failed
    the extra confirmation this destructive action requires.
    """
    return AppError(
        status=status.HTTP_403_FORBIDDEN,
        developer_message="Re-authentication password is incorrect.",
        user_message="That password is incorrect.",
        error_code="INVALID_PASSWORD",
        more_info=f"{settings.public_url}/docs",
    )


def _email_taken(email: str) -> AppError:
    """Build the 409 when the requested email belongs to another account.

    Signup already discloses that an email is registered, so change-email
    matches that behavior rather than staying silent.
    """
    return AppError(
        status=status.HTTP_409_CONFLICT,
        developer_message=f"Email '{email}' is already registered.",
        user_message="That email is already registered.",
        error_code="EMAIL_TAKEN",
        more_info=f"{settings.public_url}/docs",
    )


def _email_unchanged() -> AppError:
    """Build the 409 when the requested email equals the current one."""
    return AppError(
        status=status.HTTP_409_CONFLICT,
        developer_message="Requested email matches the current address.",
        user_message="That is already your email address.",
        error_code="EMAIL_UNCHANGED",
        more_info=f"{settings.public_url}/docs",
    )


async def _book_content_ids(
    db: DbSession, book_id: uuid.UUID
) -> tuple[list[uuid.UUID], list[uuid.UUID], list[uuid.UUID]]:
    """Return the (monster, spell, item) ids collected in a book."""
    monster_ids = list(
        await db.scalars(
            select(BookMonster.monster_id).where(BookMonster.book_id == book_id)
        )
    )
    spell_ids = list(
        await db.scalars(
            select(BookSpell.spell_id).where(BookSpell.book_id == book_id)
        )
    )
    item_ids = list(
        await db.scalars(
            select(BookItem.item_id).where(BookItem.book_id == book_id)
        )
    )
    return monster_ids, spell_ids, item_ids


async def _campaign_book_ids(
    db: DbSession, campaign_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[uuid.UUID]]:
    """Map each campaign to the ids of the books enabled on it."""
    rows = await db.execute(
        select(CampaignBook.campaign_id, CampaignBook.book_id)
        .where(CampaignBook.campaign_id.in_(campaign_ids))
        .order_by(CampaignBook.created_at, CampaignBook.book_id)
    )
    book_ids: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for campaign_id, book_id in rows:
        book_ids[campaign_id].append(book_id)
    return book_ids


async def _campaign_members(
    db: DbSession, campaign_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[CampaignMemberSummary]]:
    """Map each campaign to its roster: public handles only, by handle."""
    rows = await db.execute(
        select(
            CampaignMember.campaign_id,
            User.username,
            CampaignMember.created_at,
        )
        .join(User, User.id == CampaignMember.user_id)
        .where(CampaignMember.campaign_id.in_(campaign_ids))
        .order_by(User.username)
    )
    members: dict[uuid.UUID, list[CampaignMemberSummary]] = defaultdict(list)
    for campaign_id, handle, joined_at in rows:
        members[campaign_id].append(
            CampaignMemberSummary(
                user=Author(username=handle), joined_at=joined_at
            )
        )
    return members


async def _campaign_invites(
    db: DbSession, campaign_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[AccountExportSentInvite]]:
    """Map each campaign to its stored invites, by the invitee's handle.

    Lapsed invites are included: they stay stored until the invitee is
    invited again or the campaign is deleted (#381 will prune them).
    """
    rows = await db.execute(
        select(
            CampaignInvite.campaign_id,
            User.username,
            CampaignInvite.created_at,
            CampaignInvite.expires_at,
        )
        .join(User, User.id == CampaignInvite.invitee_user_id)
        .where(CampaignInvite.campaign_id.in_(campaign_ids))
        .order_by(User.username)
    )
    invites: dict[uuid.UUID, list[AccountExportSentInvite]] = defaultdict(list)
    for campaign_id, handle, created_at, expires_at in rows:
        invites[campaign_id].append(
            AccountExportSentInvite(
                invitee=Author(username=handle),
                created_at=created_at,
                expires_at=expires_at,
            )
        )
    return invites


async def _owned_campaigns(
    db: DbSession, user: User
) -> list[AccountExportCampaign]:
    """Return the campaigns the user runs, with books, members, and invites.

    Each child table is read once for all the campaigns, not per campaign.
    """
    campaigns = list(
        await db.scalars(
            select(Campaign)
            .where(Campaign.owner_id == user.id)
            .order_by(Campaign.created_at, Campaign.id)
        )
    )
    if not campaigns:
        return []
    campaign_ids = [campaign.id for campaign in campaigns]
    book_ids = await _campaign_book_ids(db, campaign_ids)
    members = await _campaign_members(db, campaign_ids)
    invites = await _campaign_invites(db, campaign_ids)
    return [
        AccountExportCampaign(
            id=campaign.id,
            name=campaign.name,
            slug=campaign.slug,
            description=campaign.description,
            created_at=campaign.created_at,
            updated_at=campaign.updated_at,
            book_ids=book_ids.get(campaign.id, []),
            members=members.get(campaign.id, []),
            invites=invites.get(campaign.id, []),
        )
        for campaign in campaigns
    ]


async def _campaign_memberships(
    db: DbSession, user: User
) -> list[AccountExportMembership]:
    """Return the campaigns the user plays in, with each owner's handle."""
    rows = await db.execute(
        select(
            Campaign.id,
            Campaign.name,
            User.username,
            CampaignMember.created_at,
        )
        .select_from(CampaignMember)
        .join(Campaign, Campaign.id == CampaignMember.campaign_id)
        .join(User, User.id == Campaign.owner_id)
        .where(CampaignMember.user_id == user.id)
        .order_by(CampaignMember.created_at, Campaign.id)
    )
    return [
        AccountExportMembership(
            id=campaign_id,
            name=name,
            owner=Author(username=owner_handle),
            joined_at=joined_at,
        )
        for campaign_id, name, owner_handle, joined_at in rows
    ]


async def _received_invites(
    db: DbSession, user: User
) -> list[AccountExportReceivedInvite]:
    """Return the invites stored for the user, lapsed ones included."""
    rows = await db.execute(
        select(
            Campaign.name,
            User.username,
            CampaignInvite.created_at,
            CampaignInvite.expires_at,
        )
        .select_from(CampaignInvite)
        .join(Campaign, Campaign.id == CampaignInvite.campaign_id)
        .join(User, User.id == Campaign.owner_id)
        .where(CampaignInvite.invitee_user_id == user.id)
        .order_by(CampaignInvite.created_at, CampaignInvite.id)
    )
    return [
        AccountExportReceivedInvite(
            campaign_name=campaign_name,
            owner=Author(username=owner_handle),
            created_at=created_at,
            expires_at=expires_at,
        )
        for campaign_name, owner_handle, created_at, expires_at in rows
    ]


@router.get(
    "/export",
    response_model=AccountExport,
    summary="Export the current account's data",
    responses={
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Not authenticated",
        },
    },
)
async def export_account(db: DbSession, user: CurrentUser) -> AccountExport:
    """Return a portable copy of the account and the data it holds.

    That is the account record, the books it owns, the campaigns it runs
    (with their shared books, members, and invites), the campaigns it plays
    in, and the invites waiting for it, lapsed ones included. Books list
    their content by id, not inlined, so the export stays a record of what
    the user collected rather than a copy of the catalog. Other users appear
    only by their public handle, never by email or id.
    """
    books = list(
        await db.scalars(
            select(Book)
            .where(Book.owner_id == user.id)
            .order_by(Book.created_at)
        )
    )
    export_books: list[AccountExportBook] = []
    for book in books:
        monster_ids, spell_ids, item_ids = await _book_content_ids(db, book.id)
        export_books.append(
            AccountExportBook(
                id=book.id,
                name=book.name,
                slug=book.slug,
                description=book.description,
                is_public=book.is_public,
                is_system=book.is_system,
                created_at=book.created_at,
                updated_at=book.updated_at,
                monster_ids=monster_ids,
                spell_ids=spell_ids,
                item_ids=item_ids,
            )
        )
    return AccountExport(
        exported_at=datetime.now(UTC),
        account=UserResponse.from_user(user),
        books=export_books,
        campaigns=await _owned_campaigns(db, user),
        campaign_memberships=await _campaign_memberships(db, user),
        campaign_invites=await _received_invites(db, user),
    )


@router.delete(
    "",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete the current account",
    dependencies=[Depends(require_csrf)],
    responses={
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Not authenticated",
        },
        status.HTTP_403_FORBIDDEN: {
            "model": ErrorResponse,
            "description": "CSRF token or re-auth password invalid",
        },
    },
)
async def delete_account(
    payload: AccountDeleteRequest,
    response: Response,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Permanently delete the current account after a password re-check.

    On success the user row is removed and the database cascades every
    dependent record: sessions, email tokens, the books and campaigns the
    user owns (with everything in them), and their memberships and invites
    in other campaigns. The public SRD system book has no owner, so it is
    untouched. The session and CSRF cookies are cleared, signing the
    browser out. This is irreversible.
    """
    if not await verify_password(user.password_hash, payload.password):
        raise _incorrect_password()
    await db.delete(user)
    await db.commit()
    clear_auth_cookies(response)


@router.put(
    "/password",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Change the current account's password",
    dependencies=[Depends(require_csrf)],
    responses={
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Not authenticated",
        },
        status.HTTP_403_FORBIDDEN: {
            "model": ErrorResponse,
            "description": "CSRF token or current password invalid",
        },
    },
)
async def change_password(
    payload: ChangePasswordRequest,
    response: Response,
    db: DbSession,
    user: CurrentUser,
) -> None:
    """Change the password after re-authenticating with the current one.

    On success every other session is revoked, so a password that leaked
    cannot keep riding an old session on another device, while this browser
    stays signed in on a fresh session. Any outstanding password-reset
    tokens are retired too.
    """
    if not await verify_password(user.password_hash, payload.current_password):
        raise _incorrect_password()
    user.password_hash = await hash_password(payload.new_password)
    await invalidate_tokens(db, user.id, EmailTokenPurpose.PASSWORD_RESET)
    await revoke_all_for_user(db, user.id)
    token = await create_session(db, user.id)
    set_auth_cookies(response, token)


@router.put(
    "/email",
    response_model=UserResponse,
    summary="Request a change to the current account's email",
    dependencies=[
        Depends(require_csrf),
        Depends(enforce_email_change_rate_limit),
    ],
    responses={
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Not authenticated",
        },
        status.HTTP_403_FORBIDDEN: {
            "model": ErrorResponse,
            "description": "CSRF token or current password invalid",
        },
        status.HTTP_409_CONFLICT: {
            "model": ErrorResponse,
            "description": "Email already registered or unchanged",
        },
        status.HTTP_429_TOO_MANY_REQUESTS: {
            "model": ErrorResponse,
            "description": "Too many change-email requests",
        },
    },
)
async def change_email(
    payload: ChangeEmailRequest,
    db: DbSession,
    user: CurrentUser,
    background_tasks: BackgroundTasks,
) -> UserResponse:
    """Stage a new email address and email it a confirmation link.

    The live email does not change yet: the address is stored as pending
    and a confirmation link is sent to it. It becomes the account's email
    only once that link is confirmed (POST /auth/email-change/confirm), so
    a mistyped address cannot capture the account. Requires the current
    password.
    """
    if not await verify_password(user.password_hash, payload.current_password):
        raise _incorrect_password()
    new_email = payload.new_email.lower()
    if new_email == user.email:
        raise _email_unchanged()
    taken = await db.scalar(select(User.id).where(User.email == new_email))
    if taken is not None:
        raise _email_taken(new_email)
    user.pending_email = new_email
    await invalidate_tokens(db, user.id, EmailTokenPurpose.EMAIL_CHANGE)
    token = await issue_token(
        db,
        user.id,
        EmailTokenPurpose.EMAIL_CHANGE,
        settings.email_change_ttl_seconds,
    )
    background_tasks.add_task(mailer.send_email_change_email, new_email, token)
    await db.refresh(user)
    return UserResponse.from_user(user)


def _preferences(user: User) -> AccountPreferences:
    return UserResponse.from_user(user).preferences


async def _load_preferences(user: User) -> AccountPreferences:
    return _preferences(user)


@router.get(
    "/preferences",
    response_model=AccountPreferences,
    summary="Get the current account's preferences",
    responses={
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Not authenticated",
        },
    },
)
async def get_preferences(
    user: CurrentUser, response: Response
) -> AccountPreferences:
    """Return the account's preferences.

    The response advertises the patch format PATCH accepts in
    ``Accept-Patch``.
    """
    response.headers["Accept-Patch"] = MERGE_PATCH
    return _preferences(user)


@router.patch(
    "/preferences",
    response_model=AccountPreferences,
    summary="Update the current account's preferences",
    dependencies=[Depends(require_csrf), Depends(require_merge_patch())],
    responses={
        **PATCHED_RESPONSE,
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Not authenticated",
        },
        status.HTTP_403_FORBIDDEN: {
            "model": ErrorResponse,
            "description": "CSRF token invalid",
        },
        **PRECONDITION_FAILED_RESPONSE,
        **UNSUPPORTED_PATCH_RESPONSE,
        status.HTTP_422_UNPROCESSABLE_CONTENT: {
            "model": ErrorResponse,
            "description": "Validation error",
        },
    },
)
async def update_preferences(
    payload: Annotated[AccountPreferencesPatch, Body(media_type=MERGE_PATCH)],
    preconditions: WritePreconditions,
    request: Request,
    response: Response,
    db: DbSession,
    user: CurrentUser,
) -> AccountPreferences:
    """Apply a JSON Merge Patch (RFC 7396) and return the updated preferences.

    Send only the preferences to change: members left out stay as they are,
    and null clears one. The preferred edition is the one clients show by
    default; it does not change what the API serves to a request that names
    no edition. Send the preferences' `ETag` in `If-Match` to update only
    the version you loaded; the response carries the new one.
    """
    await preconditions.check(db, user, lambda: _load_preferences(user))
    for field in payload.model_fields_set:
        setattr(user, field, getattr(payload, field))
    await db.commit()
    await db.refresh(user)
    preferences = _preferences(user)
    set_updated_validators(request, response, preferences)
    return preferences
