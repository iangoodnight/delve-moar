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
from app.models import (
    Book,
    BookItem,
    BookMonster,
    BookSpell,
    EmailTokenPurpose,
    User,
)
from app.rate_limit import enforce_email_change_rate_limit
from app.schemas.account import (
    AccountDeleteRequest,
    AccountExport,
    AccountExportBook,
    ChangeEmailRequest,
    ChangePasswordRequest,
)
from app.schemas.auth import UserResponse
from app.schemas.errors import ErrorResponse
from app.schemas.preferences import (
    MERGE_PATCH_MEDIA_TYPE,
    AccountPreferences,
    AccountPreferencesPatch,
)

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
    """Return a portable copy of the account record and its owned books.

    Books list their content by id, not inlined, so the export stays a
    record of what the user collected rather than a copy of the catalog.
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
    dependent record: sessions, email tokens, and the user's owned books
    (and, through the books, their content memberships). The public SRD
    system book has no owner, so it is untouched. The session and CSRF
    cookies are cleared, signing the browser out. This is irreversible.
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


def _require_merge_patch(request: Request) -> None:
    """Reject a PATCH whose body is not a JSON Merge Patch (RFC 5789 §2.2).

    Raises:
        AppError: With status 415 and an ``Accept-Patch`` header naming the
            supported patch format.
    """
    media_type = request.headers.get("content-type", "").split(";")[0]
    if media_type.strip().lower() != MERGE_PATCH_MEDIA_TYPE:
        raise AppError(
            status=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            error_code="UNSUPPORTED_MEDIA_TYPE",
            developer_message=(
                f"PATCH takes {MERGE_PATCH_MEDIA_TYPE} (RFC 7396); got "
                f"{media_type.strip() or 'no Content-Type'}."
            ),
            user_message="Unsupported request format.",
            more_info=f"{settings.public_url}/docs",
            headers=_ACCEPT_PATCH,
        )


_ACCEPT_PATCH = {"Accept-Patch": MERGE_PATCH_MEDIA_TYPE}


def _preferences(user: User) -> AccountPreferences:
    return UserResponse.from_user(user).preferences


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
    response.headers.update(_ACCEPT_PATCH)
    return _preferences(user)


@router.patch(
    "/preferences",
    response_model=AccountPreferences,
    summary="Update the current account's preferences",
    dependencies=[Depends(require_csrf), Depends(_require_merge_patch)],
    responses={
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Not authenticated",
        },
        status.HTTP_403_FORBIDDEN: {
            "model": ErrorResponse,
            "description": "CSRF token invalid",
        },
        status.HTTP_415_UNSUPPORTED_MEDIA_TYPE: {
            "model": ErrorResponse,
            "description": "Body is not application/merge-patch+json",
        },
        status.HTTP_422_UNPROCESSABLE_CONTENT: {
            "model": ErrorResponse,
            "description": "Validation error",
        },
    },
)
async def update_preferences(
    payload: Annotated[
        AccountPreferencesPatch, Body(media_type=MERGE_PATCH_MEDIA_TYPE)
    ],
    request: Request,
    response: Response,
    db: DbSession,
    user: CurrentUser,
) -> AccountPreferences:
    """Apply a JSON Merge Patch (RFC 7396) and return the updated preferences.

    Send only the preferences to change: members left out stay as they are,
    and null clears one. The preferred edition is the one clients show by
    default; it does not change what the API serves to a request that names
    no edition.
    """
    for field in payload.model_fields_set:
        setattr(user, field, getattr(payload, field))
    await db.commit()
    await db.refresh(user)
    response.headers["Content-Location"] = request.url.path
    return _preferences(user)
