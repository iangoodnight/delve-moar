"""Endpoint tests for account self-service: export and deletion (#280).

httpx persists the session and CSRF cookies set at signup, so later
requests on the same client are authenticated automatically. The test DB
is built from ORM metadata, so the SRD system book is seeded explicitly
rather than backfilled by a migration.
"""

import uuid
from typing import Any

from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import (
    Book,
    BookMonster,
    EmailToken,
    Monster,
    Session,
    User,
)

ACCOUNT = "/v1/account"
PASSWORD = "supersecret"
NEW_PASSWORD = "newsupersecret"


def _csrf_header(client: AsyncClient) -> dict[str, str]:
    """Echo the CSRF cookie back in the double-submit header."""
    return {"X-CSRF-Token": client.cookies[settings.csrf_cookie_name]}


async def _signup(client: AsyncClient, username: str) -> dict[str, Any]:
    """Register and authenticate a user; return the account payload."""
    resp = await client.post(
        "/v1/auth/signup",
        json={
            "username": username,
            "email": f"{username}@example.com",
            "password": PASSWORD,
        },
    )
    assert resp.status_code == 201
    account: dict[str, Any] = resp.json()
    return account


async def _seed_monster(db_session: AsyncSession, slug: str) -> Monster:
    """Insert a minimal monster row and return it."""
    monster = Monster(
        slug=slug,
        source_namespace="srd-5.1",
        name=slug.replace("-", " ").title(),
        monster_type="beast",
        challenge_rating=None,
        content={},
        content_source={},
    )
    db_session.add(monster)
    await db_session.flush()
    return monster


async def _seed_system_book(db_session: AsyncSession) -> Book:
    """Insert a public, read-only system book (stands in for the SRD book)."""
    book = Book(
        owner_id=None,
        name="SRD 5.1",
        slug="srd-5.1",
        description=None,
        is_public=True,
        is_system=True,
    )
    db_session.add(book)
    await db_session.flush()
    return book


async def _count(db_session: AsyncSession, model: Any, **where: Any) -> int:
    """Count rows of ``model`` matching the given column equality filters."""
    stmt = select(func.count()).select_from(model)
    for column, value in where.items():
        stmt = stmt.where(getattr(model, column) == value)
    return await db_session.scalar(stmt) or 0


async def test_delete_account_cascades_and_signs_out(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Deleting an account removes the user and every dependent record."""
    account = await _signup(db_client, "deleter")
    user_id = uuid.UUID(account["id"])

    # Give the user a book with a piece of content in it.
    monster = await _seed_monster(db_session, "goblin")
    create = await db_client.post(
        "/v1/books",
        json={"name": "My Collection"},
        headers=_csrf_header(db_client),
    )
    assert create.status_code == 201
    book_id = create.json()["id"]
    add = await db_client.put(
        f"/v1/books/{book_id}/monsters/{monster.id}",
        headers=_csrf_header(db_client),
    )
    assert add.status_code == 204

    # A system book with no owner must survive the deletion.
    system_book = await _seed_system_book(db_session)

    resp = await db_client.request(
        "DELETE",
        ACCOUNT,
        json={"password": PASSWORD},
        headers=_csrf_header(db_client),
    )
    assert resp.status_code == 204

    # User and everything owned by (or referencing) it are gone.
    assert await db_session.get(User, user_id) is None
    assert await _count(db_session, Session, user_id=user_id) == 0
    assert await _count(db_session, EmailToken, user_id=user_id) == 0
    assert await _count(db_session, Book, owner_id=user_id) == 0
    assert await _count(db_session, BookMonster, book_id=book_id) == 0

    # The SRD content row and the system book are untouched.
    assert await db_session.get(Monster, monster.id) is not None
    assert await db_session.get(Book, system_book.id) is not None

    # The browser is signed out: the session cookie no longer authenticates.
    me = await db_client.get("/v1/auth/me")
    assert me.status_code == 401


async def test_delete_account_wrong_password_is_forbidden(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    """A wrong re-auth password returns 403 and leaves the account intact."""
    account = await _signup(db_client, "keeper")
    user_id = uuid.UUID(account["id"])

    resp = await db_client.request(
        "DELETE",
        ACCOUNT,
        json={"password": "wrong-password"},
        headers=_csrf_header(db_client),
    )
    assert resp.status_code == 403
    assert resp.json()["errorCode"] == "INVALID_PASSWORD"
    assert await db_session.get(User, user_id) is not None


async def test_delete_account_requires_csrf(db_client: AsyncClient) -> None:
    """Deletion without the CSRF header is rejected before the password."""
    await _signup(db_client, "nocsrf")
    resp = await db_client.request(
        "DELETE", ACCOUNT, json={"password": PASSWORD}
    )
    assert resp.status_code == 403
    assert resp.json()["errorCode"] == "CSRF_FAILED"


async def test_delete_account_requires_authentication(
    db_client: AsyncClient,
) -> None:
    """With CSRF satisfied but no session, deletion is unauthenticated (401)."""
    db_client.cookies.set(settings.csrf_cookie_name, "anon-token")
    resp = await db_client.request(
        "DELETE",
        ACCOUNT,
        json={"password": PASSWORD},
        headers={"X-CSRF-Token": "anon-token"},
    )
    assert resp.status_code == 401


async def test_export_returns_account_and_owned_books(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    """The export carries the owner's account view and their books' ids."""
    await _signup(db_client, "exporter")
    monster = await _seed_monster(db_session, "kobold")
    create = await db_client.post(
        "/v1/books",
        json={"name": "Session Prep", "description": "Next week"},
        headers=_csrf_header(db_client),
    )
    book_id = create.json()["id"]
    await db_client.put(
        f"/v1/books/{book_id}/monsters/{monster.id}",
        headers=_csrf_header(db_client),
    )

    resp = await db_client.get(f"{ACCOUNT}/export")
    assert resp.status_code == 200
    body = resp.json()

    assert body["account"]["username"] == "exporter"
    assert body["account"]["email"] == "exporter@example.com"
    assert "exportedAt" in body

    books = {book["id"]: book for book in body["books"]}
    assert book_id in books
    exported = books[book_id]
    assert exported["name"] == "Session Prep"
    assert exported["monsterIds"] == [str(monster.id)]
    assert exported["spellIds"] == []
    assert exported["itemIds"] == []


async def test_export_requires_authentication(db_client: AsyncClient) -> None:
    """An anonymous caller cannot export an account."""
    resp = await db_client.get(f"{ACCOUNT}/export")
    assert resp.status_code == 401


# ── change password ──────────────────────────────────────────────────────────


async def test_change_password_updates_credentials(
    db_client: AsyncClient,
) -> None:
    """The new password authenticates afterward and the old one does not."""
    await _signup(db_client, "rotator")

    resp = await db_client.put(
        f"{ACCOUNT}/password",
        json={"currentPassword": PASSWORD, "newPassword": NEW_PASSWORD},
        headers=_csrf_header(db_client),
    )
    assert resp.status_code == 204

    db_client.cookies.clear()
    old = await db_client.post(
        "/v1/auth/login",
        json={"identifier": "rotator", "password": PASSWORD},
    )
    assert old.status_code == 401
    new = await db_client.post(
        "/v1/auth/login",
        json={"identifier": "rotator", "password": NEW_PASSWORD},
    )
    assert new.status_code == 200


async def test_change_password_keeps_current_revokes_other_sessions(
    db_client: AsyncClient,
) -> None:
    """This browser stays signed in; every prior session is revoked."""
    await _signup(db_client, "multi")
    session_a = db_client.cookies[settings.session_cookie_name]

    # A second sign-in stands in for another device; the jar now holds B.
    login = await db_client.post(
        "/v1/auth/login",
        json={"identifier": "multi", "password": PASSWORD},
    )
    assert login.status_code == 200
    session_b = db_client.cookies[settings.session_cookie_name]
    assert session_b != session_a

    resp = await db_client.put(
        f"{ACCOUNT}/password",
        json={"currentPassword": PASSWORD, "newPassword": NEW_PASSWORD},
        headers=_csrf_header(db_client),
    )
    assert resp.status_code == 204

    # The current browser was re-issued a fresh session and stays signed in.
    assert (await db_client.get("/v1/auth/me")).status_code == 200

    # Both sessions that existed before the change no longer authenticate.
    db_client.cookies.set(settings.session_cookie_name, session_a)
    assert (await db_client.get("/v1/auth/me")).status_code == 401
    db_client.cookies.set(settings.session_cookie_name, session_b)
    assert (await db_client.get("/v1/auth/me")).status_code == 401


async def test_change_password_wrong_current_is_forbidden(
    db_client: AsyncClient,
) -> None:
    """A wrong current password is rejected and leaves the password intact."""
    await _signup(db_client, "careful")

    resp = await db_client.put(
        f"{ACCOUNT}/password",
        json={
            "currentPassword": "not-my-password",
            "newPassword": NEW_PASSWORD,
        },
        headers=_csrf_header(db_client),
    )
    assert resp.status_code == 403
    assert resp.json()["errorCode"] == "INVALID_PASSWORD"

    # The original password still works.
    db_client.cookies.clear()
    login = await db_client.post(
        "/v1/auth/login",
        json={"identifier": "careful", "password": PASSWORD},
    )
    assert login.status_code == 200


async def test_change_password_requires_csrf(db_client: AsyncClient) -> None:
    """Without the CSRF header the change is rejected before the password."""
    await _signup(db_client, "nocsrfpw")
    resp = await db_client.put(
        f"{ACCOUNT}/password",
        json={"currentPassword": PASSWORD, "newPassword": NEW_PASSWORD},
    )
    assert resp.status_code == 403
    assert resp.json()["errorCode"] == "CSRF_FAILED"


async def test_change_password_requires_authentication(
    db_client: AsyncClient,
) -> None:
    """With CSRF satisfied but no session, the change is unauthenticated."""
    db_client.cookies.set(settings.csrf_cookie_name, "anon-token")
    resp = await db_client.put(
        f"{ACCOUNT}/password",
        json={"currentPassword": PASSWORD, "newPassword": NEW_PASSWORD},
        headers={"X-CSRF-Token": "anon-token"},
    )
    assert resp.status_code == 401


async def test_change_password_rejects_short_password(
    db_client: AsyncClient,
) -> None:
    """A too-short new password fails validation (422)."""
    await _signup(db_client, "shortpw")
    resp = await db_client.put(
        f"{ACCOUNT}/password",
        json={"currentPassword": PASSWORD, "newPassword": "short"},
        headers=_csrf_header(db_client),
    )
    assert resp.status_code == 422


PREFERENCES = f"{ACCOUNT}/preferences"
MERGE_PATCH = {"Content-Type": "application/merge-patch+json"}


async def _patch_preferences(
    client: AsyncClient, body: dict[str, Any], **headers: str
) -> Any:
    return await client.patch(
        PREFERENCES,
        json=body,
        headers={**_csrf_header(client), **MERGE_PATCH, **headers},
    )


async def test_new_accounts_have_no_preferred_edition(
    db_client: AsyncClient,
) -> None:
    """Nothing is chosen at signup; null means clients use the 2014 default."""
    account = await _signup(db_client, "freshprefs")
    assert account["preferences"] == {"preferredEdition": None}
    resp = await db_client.get(PREFERENCES)
    assert resp.status_code == 200
    assert resp.json() == {"preferredEdition": None}
    assert resp.headers["accept-patch"] == "application/merge-patch+json"


async def test_preferences_merge_patch_sets_and_clears(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    """A merge patch sets a member, null clears it, and {} changes nothing."""
    await _signup(db_client, "prefsetter")

    resp = await _patch_preferences(db_client, {"preferredEdition": "2024"})
    assert resp.status_code == 200
    assert resp.json() == {"preferredEdition": "2024"}
    assert resp.headers["content-location"] == "/v1/account/preferences"
    stored = await db_session.scalar(
        select(User.preferred_edition).where(User.username == "prefsetter")
    )
    assert stored == "2024"
    me = await db_client.get("/v1/auth/me")
    assert me.json()["preferences"] == {"preferredEdition": "2024"}
    export = await db_client.get(f"{ACCOUNT}/export")
    assert export.json()["account"]["preferences"] == {
        "preferredEdition": "2024"
    }

    untouched = await _patch_preferences(db_client, {})
    assert untouched.status_code == 200
    assert untouched.json() == {"preferredEdition": "2024"}

    cleared = await _patch_preferences(db_client, {"preferredEdition": None})
    assert cleared.status_code == 200
    assert cleared.json() == {"preferredEdition": None}


async def test_preferences_update_is_committed(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    """The change outlives the request's transaction.

    The test session joins the outer transaction through savepoints, so a
    rollback here discards anything the endpoint did not commit.
    """
    await _signup(db_client, "prefcommit")
    resp = await _patch_preferences(db_client, {"preferredEdition": "2024"})
    assert resp.status_code == 200
    await db_session.rollback()
    stored = await db_session.scalar(
        select(User.preferred_edition).where(User.username == "prefcommit")
    )
    assert stored == "2024"


async def test_preferences_patch_requires_a_merge_patch(
    db_client: AsyncClient,
) -> None:
    """Plain JSON is not a patch format: 415 with the one we accept."""
    await _signup(db_client, "prefjson")
    resp = await db_client.patch(
        PREFERENCES,
        json={"preferredEdition": "2024"},
        headers=_csrf_header(db_client),
    )
    assert resp.status_code == 415
    assert resp.headers["accept-patch"] == "application/merge-patch+json"
    assert resp.json()["errorCode"] == "UNSUPPORTED_MEDIA_TYPE"


async def test_preferences_reject_unknown_members(
    db_client: AsyncClient,
) -> None:
    """A typo is a 422, not a silent no-op."""
    await _signup(db_client, "preftypo")
    resp = await _patch_preferences(db_client, {"preferedEdition": "2024"})
    assert resp.status_code == 422


async def test_preferences_reject_an_unknown_edition(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "prefbogus")
    resp = await _patch_preferences(db_client, {"preferredEdition": "2030"})
    assert resp.status_code == 422


async def test_preferences_cannot_be_replaced_with_put(
    db_client: AsyncClient,
) -> None:
    """The resource is read with GET and changed with PATCH only."""
    await _signup(db_client, "prefput")
    resp = await db_client.put(
        PREFERENCES,
        json={"preferredEdition": "2024"},
        headers=_csrf_header(db_client),
    )
    # Allow should list GET and PATCH, but the router names only the first
    # matching route's methods; the RFC 9110 audit tracks that app-wide
    assert resp.status_code == 405


async def test_preferences_require_csrf(db_client: AsyncClient) -> None:
    await _signup(db_client, "prefcsrf")
    resp = await db_client.patch(
        PREFERENCES, json={"preferredEdition": "2024"}, headers=MERGE_PATCH
    )
    assert resp.status_code == 403


async def test_preferences_require_authentication(
    db_client: AsyncClient,
) -> None:
    """With CSRF satisfied but no session, both methods are unauthenticated."""
    assert (await db_client.get(PREFERENCES)).status_code == 401
    db_client.cookies.set(settings.csrf_cookie_name, "anon-token")
    resp = await db_client.patch(
        PREFERENCES,
        json={"preferredEdition": "2024"},
        headers={"X-CSRF-Token": "anon-token", **MERGE_PATCH},
    )
    assert resp.status_code == 401


def test_the_public_author_projection_never_carries_preferences() -> None:
    # other users only ever see the Author projection
    from app.schemas.auth import Author

    assert set(Author.model_fields) == {"username"}
