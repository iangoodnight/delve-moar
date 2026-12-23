"""Endpoint tests for the books API (ADR 0014).

httpx persists cookies on the client, so the session and CSRF cookies set
at signup carry into later requests automatically. The test DB is built
from the ORM metadata, not the migration, so system books are seeded
explicitly via ``db_session`` rather than backfilled.
"""

import json
import uuid
from collections.abc import Callable
from typing import Any

import pytest
from fastapi import status
from httpx import ASGITransport, AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.main import app
from app.merge_patch import MERGE_PATCH
from app.models import (
    Book,
    BookMonster,
    CampaignMember,
    Item,
    Monster,
    Spell,
    User,
)

BOOKS = "/v1/books"
CAMPAIGNS = "/v1/campaigns"
# the deprecation headers every running deprecation sends (#524)
DEPRECATION = "@1796083200"
SUNSET = "Mon, 01 Mar 2027 00:00:00 GMT"

# resource path -> (ORM model, row factory keyed by index, detail count key)
_CONTENT: dict[
    str,
    tuple[
        type[Item] | type[Monster] | type[Spell],
        Callable[[int], dict[str, Any]],
        str,
    ],
] = {
    "monsters": (
        Monster,
        lambda i: {
            "slug": f"monster-{i}",
            "source_namespace": "srd-5.1",
            "name": f"Monster {i}",
            "monster_type": "beast",
            "challenge_rating": None,
            "content": {},
            "content_source": {},
        },
        "monsterCount",
    ),
    "spells": (
        Spell,
        lambda i: {
            "slug": f"spell-{i}",
            "source_namespace": "srd-5.1",
            "name": f"Spell {i}",
            "level": 1,
            "school": "evocation",
            "content": {},
            "content_source": {},
        },
        "spellCount",
    ),
    "items": (
        Item,
        lambda i: {
            "slug": f"item-{i}",
            "source_namespace": "srd-5.1",
            "name": f"Item {i}",
            "item_category": "weapon",
            "rarity": None,
            "content": {},
            "content_source": {},
        },
        "itemCount",
    ),
}


def _csrf_header(client: AsyncClient) -> dict[str, str]:
    """Echo the CSRF cookie back in the double-submit header."""
    return {"X-CSRF-Token": client.cookies[settings.csrf_cookie_name]}


async def _signup(client: AsyncClient, username: str) -> None:
    """Register and authenticate a user on the client."""
    resp = await client.post(
        "/v1/auth/signup",
        json={
            "username": username,
            "email": f"{username}@example.com",
            "password": "supersecret",
        },
    )
    assert resp.status_code == status.HTTP_201_CREATED


async def _seed_system_book(db_session: AsyncSession) -> Book:
    """Insert a public, read-only system book (stands in for the SRD book)."""
    book = Book(
        owner_id=None,
        name="SRD 5.1",
        slug="srd-5.1",
        description="System book.",
        is_public=True,
        is_system=True,
    )
    db_session.add(book)
    await db_session.flush()
    await db_session.refresh(book)
    return book


def _other_client() -> AsyncClient:
    """A second client with its own cookie jar, for another user."""
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


async def _campaign_sharing(
    client: AsyncClient, name: str, *book_ids: str
) -> str:
    """Create a campaign on the client's account that shares the books."""
    resp = await client.post(
        CAMPAIGNS, json={"name": name}, headers=_csrf_header(client)
    )
    assert resp.status_code == status.HTTP_201_CREATED
    campaign_id: str = resp.json()["id"]
    for book_id in book_ids:
        enabled = await client.put(
            f"{CAMPAIGNS}/{campaign_id}/books/{book_id}",
            headers=_csrf_header(client),
        )
        assert enabled.status_code == status.HTTP_201_CREATED
    return campaign_id


async def _join(
    db_session: AsyncSession, campaign_id: str, username: str
) -> None:
    """Seed a membership directly; the invite flow has its own tests."""
    user_id = await db_session.scalar(
        select(User.id).where(User.username == username)
    )
    db_session.add(
        CampaignMember(campaign_id=uuid.UUID(campaign_id), user_id=user_id)
    )
    await db_session.flush()


async def test_list_requires_auth(db_client: AsyncClient) -> None:
    resp = await db_client.get(BOOKS)
    assert resp.status_code == status.HTTP_401_UNAUTHORIZED


async def test_new_book(db_client: AsyncClient) -> None:
    await _signup(db_client, "creator")
    resp = await db_client.post(
        BOOKS,
        json={"name": "Fantasy Monsters", "description": "Big lizards."},
        headers=_csrf_header(db_client),
    )
    assert resp.status_code == status.HTTP_201_CREATED
    body = resp.json()
    assert body["name"] == "Fantasy Monsters"
    assert body["description"] == "Big lizards."
    assert body["isSystem"] is False
    assert body["isPublic"] is False
    assert body["owner"] == {"username": "creator"}
    assert body["role"] == "owner"
    assert body["monsterCount"] == 0
    assert body["spellCount"] == 0
    assert body["itemCount"] == 0


async def test_create_requires_csrf(db_client: AsyncClient) -> None:
    await _signup(db_client, "nocsrf")
    resp = await db_client.post(BOOKS, json={"name": "No CSRF"})
    assert resp.status_code == status.HTTP_403_FORBIDDEN


async def test_create_rejects_blank_name(db_client: AsyncClient) -> None:
    await _signup(db_client, "blankname")
    resp = await db_client.post(
        BOOKS, json={"name": ""}, headers=_csrf_header(db_client)
    )
    assert resp.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT


async def test_list_includes_own_and_public_books(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    await _seed_system_book(db_session)
    await _signup(db_client, "lister")
    await db_client.post(
        BOOKS, json={"name": "Mine"}, headers=_csrf_header(db_client)
    )

    resp = await db_client.get(BOOKS)
    assert resp.status_code == status.HTTP_200_OK
    names = {b["name"] for b in resp.json()["data"]}
    assert {"Mine", "SRD 5.1"} <= names


async def test_list_scope_owned_excludes_public_books(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    await _seed_system_book(db_session)
    await _signup(db_client, "owneronly")
    await db_client.post(
        BOOKS, json={"name": "Mine"}, headers=_csrf_header(db_client)
    )

    resp = await db_client.get(BOOKS, params={"scope": "owned"})
    assert resp.status_code == status.HTTP_200_OK
    names = {b["name"] for b in resp.json()["data"]}
    assert names == {"Mine"}


async def test_list_invalid_scope_422(db_client: AsyncClient) -> None:
    await _signup(db_client, "badscope")
    resp = await db_client.get(BOOKS, params={"scope": "everything"})
    assert resp.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT


async def test_list_scope_shared_lists_books_shared_through_a_campaign(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    await _seed_system_book(db_session)
    await _signup(db_client, "sharingdm")
    shared = await _new_book(db_client, "Shared Lore")
    await _new_book(db_client, "DM Notes")  # never enabled anywhere
    campaign_id = await _campaign_sharing(db_client, "Weekly Game", shared)
    async with _other_client() as player:
        await _signup(player, "sharedplayer")
        await _new_book(player, "My Own")
        await _join(db_session, campaign_id, "sharedplayer")

        resp = await player.get(BOOKS, params={"scope": "shared"})
        assert resp.status_code == status.HTTP_200_OK
        # not the player's own book, and not the public system book
        assert [b["name"] for b in resp.json()["data"]] == ["Shared Lore"]

        # 'all' is still every book the player can read
        everything = await player.get(BOOKS)
        names = {b["name"] for b in everything.json()["data"]}
        assert {"Shared Lore", "My Own", "SRD 5.1"} <= names
        assert "DM Notes" not in names


async def test_list_scope_shared_lists_a_book_on_two_campaigns_once(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    await _signup(db_client, "twicedm")
    book_id = await _new_book(db_client, "Bestiary")
    monday = await _campaign_sharing(db_client, "Monday Game", book_id)
    friday = await _campaign_sharing(db_client, "Friday Game", book_id)
    async with _other_client() as player:
        await _signup(player, "twiceplayer")
        await _join(db_session, monday, "twiceplayer")
        await _join(db_session, friday, "twiceplayer")

        body = (await player.get(BOOKS, params={"scope": "shared"})).json()
        assert [b["id"] for b in body["data"]] == [book_id]
        assert body["metadata"]["resultset"]["count"] == 1


async def test_list_scope_shared_needs_a_membership(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    # a book on a campaign you never joined, or have left, is not shared
    await _signup(db_client, "otherdm")
    book_id = await _new_book(db_client, "Secret Plans")
    campaign_id = await _campaign_sharing(db_client, "Their Game", book_id)
    async with _other_client() as player:
        await _signup(player, "outsideplayer")
        resp = await player.get(BOOKS, params={"scope": "shared"})
        assert resp.json()["data"] == []

        await _join(db_session, campaign_id, "outsideplayer")
        left = await player.delete(
            f"{CAMPAIGNS}/{campaign_id}/members/outsideplayer",
            headers=_csrf_header(player),
        )
        assert left.status_code == status.HTTP_204_NO_CONTENT
        resp = await player.get(BOOKS, params={"scope": "shared"})
        assert resp.json()["data"] == []


async def test_list_scope_shared_leaves_out_your_own_books(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    # the DM's enabled book is theirs, not shared with them, even if they
    # somehow ended up on their own campaign's roster
    await _signup(db_client, "ownbookdm")
    book_id = await _new_book(db_client, "House Rules")
    campaign_id = await _campaign_sharing(db_client, "Home Game", book_id)
    resp = await db_client.get(BOOKS, params={"scope": "shared"})
    assert resp.json()["data"] == []

    await _join(db_session, campaign_id, "ownbookdm")
    resp = await db_client.get(BOOKS, params={"scope": "shared"})
    assert resp.json()["data"] == []


async def test_role_says_whether_you_own_the_book(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    await _seed_system_book(db_session)
    await _signup(db_client, "roledm")
    shared = await _new_book(db_client, "Shared Lore")
    campaign_id = await _campaign_sharing(db_client, "Role Game", shared)
    assert (await db_client.get(f"{BOOKS}/{shared}")).json()["role"] == "owner"
    async with _other_client() as player:
        await _signup(player, "roleplayer")
        await _new_book(player, "My Own")
        await _join(db_session, campaign_id, "roleplayer")

        listed = (await player.get(BOOKS)).json()["data"]
        assert {b["name"]: b["role"] for b in listed} == {
            "My Own": "owner",
            "SRD 5.1": "reader",
            "Shared Lore": "reader",
        }
        detail = await player.get(f"{BOOKS}/{shared}")
        assert detail.json()["role"] == "reader"


async def test_owner_names_the_author_of_a_shared_book(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    # the owner field is the author projection for every book but a system
    # book, not only for the viewer's own
    await _seed_system_book(db_session)
    await _signup(db_client, "authordm")
    shared = await _new_book(db_client, "Shared Lore")
    campaign_id = await _campaign_sharing(db_client, "Author Game", shared)
    async with _other_client() as player:
        await _signup(player, "authorplayer")
        await _new_book(player, "My Own")
        await _join(db_session, campaign_id, "authorplayer")

        listed = (await player.get(BOOKS)).json()["data"]
        assert {b["name"]: b["owner"] for b in listed} == {
            "My Own": {"username": "authorplayer"},
            "SRD 5.1": None,
            "Shared Lore": {"username": "authordm"},
        }
        shared_only = await player.get(BOOKS, params={"scope": "shared"})
        assert [b["owner"] for b in shared_only.json()["data"]] == [
            {"username": "authordm"}
        ]
        detail = await player.get(f"{BOOKS}/{shared}")
        assert detail.json()["owner"] == {"username": "authordm"}


async def test_campaign_member_cannot_change_a_shared_book(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    # the web hides a reader's controls, but the API is the guard: a member
    # can read the DM's book and nothing more
    in_book = await _seed_content(db_session, "monsters", 1)
    not_in_book = await _seed_content(db_session, "monsters", 2)
    await _signup(db_client, "guarddm")
    book_id = await _new_book(db_client, "Guarded")
    db_session.add(BookMonster(book_id=uuid.UUID(book_id), monster_id=in_book))
    await db_session.flush()
    campaign_id = await _campaign_sharing(db_client, "Guarded Game", book_id)
    async with _other_client() as player:
        await _signup(player, "guardplayer")
        await _join(db_session, campaign_id, "guardplayer")
        csrf = _csrf_header(player)
        assert (
            await player.get(f"{BOOKS}/{book_id}")
        ).status_code == status.HTTP_200_OK

        renamed = await player.patch(
            f"{BOOKS}/{book_id}",
            content=json.dumps({"name": "Mine now"}),
            headers={**csrf, "Content-Type": MERGE_PATCH},
        )
        deleted = await player.delete(f"{BOOKS}/{book_id}", headers=csrf)
        added = await player.put(
            f"{BOOKS}/{book_id}/monsters/{not_in_book}", headers=csrf
        )
        removed = await player.delete(
            f"{BOOKS}/{book_id}/monsters/{in_book}", headers=csrf
        )
        assert [r.status_code for r in (renamed, deleted, added, removed)] == [
            403,
            403,
            403,
            403,
        ]

    after = (await db_client.get(f"{BOOKS}/{book_id}")).json()
    assert after["name"] == "Guarded"
    assert after["monsterCount"] == 1


async def test_get_book(db_client: AsyncClient) -> None:
    await _signup(db_client, "getter")
    created = await db_client.post(
        BOOKS, json={"name": "Readme"}, headers=_csrf_header(db_client)
    )
    book_id = created.json()["id"]

    resp = await db_client.get(f"{BOOKS}/{book_id}")
    assert resp.status_code == status.HTTP_200_OK
    assert resp.json()["name"] == "Readme"


async def test_get_missing_book_404(db_client: AsyncClient) -> None:
    await _signup(db_client, "missing")
    resp = await db_client.get(f"{BOOKS}/{uuid.uuid4()}")
    assert resp.status_code == status.HTTP_404_NOT_FOUND


async def test_update_book(db_client: AsyncClient) -> None:
    await _signup(db_client, "editor")
    created = await db_client.post(
        BOOKS,
        json={"name": "Old", "description": "old"},
        headers=_csrf_header(db_client),
    )
    book_id = created.json()["id"]

    resp = await db_client.patch(
        f"{BOOKS}/{book_id}",
        json={"name": "New"},
        headers=_csrf_header(db_client),
    )
    assert resp.status_code == status.HTTP_200_OK
    body = resp.json()
    assert body["name"] == "New"
    # Unprovided fields are left unchanged.
    assert body["description"] == "old"


async def test_delete_book(db_client: AsyncClient) -> None:
    await _signup(db_client, "deleter")
    created = await db_client.post(
        BOOKS, json={"name": "Doomed"}, headers=_csrf_header(db_client)
    )
    book_id = created.json()["id"]

    resp = await db_client.delete(
        f"{BOOKS}/{book_id}", headers=_csrf_header(db_client)
    )
    assert resp.status_code == status.HTTP_204_NO_CONTENT
    assert (
        await db_client.get(f"{BOOKS}/{book_id}")
    ).status_code == status.HTTP_404_NOT_FOUND


async def test_other_users_private_book_is_hidden(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "owneruser")
    created = await db_client.post(
        BOOKS, json={"name": "Secret"}, headers=_csrf_header(db_client)
    )
    book_id = created.json()["id"]

    # Re-signup switches the persisted cookies to a different user.
    await _signup(db_client, "intruder")
    assert (
        await db_client.get(f"{BOOKS}/{book_id}")
    ).status_code == status.HTTP_404_NOT_FOUND
    patched = await db_client.patch(
        f"{BOOKS}/{book_id}",
        json={"name": "Hijacked"},
        headers=_csrf_header(db_client),
    )
    assert patched.status_code == status.HTTP_404_NOT_FOUND


async def test_system_book_is_readable_but_not_writable(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    book = await _seed_system_book(db_session)
    await _signup(db_client, "reader")

    assert (
        await db_client.get(f"{BOOKS}/{book.id}")
    ).status_code == status.HTTP_200_OK
    patched = await db_client.patch(
        f"{BOOKS}/{book.id}",
        json={"name": "Mine now"},
        headers=_csrf_header(db_client),
    )
    assert patched.status_code == status.HTTP_403_FORBIDDEN
    deleted = await db_client.delete(
        f"{BOOKS}/{book.id}", headers=_csrf_header(db_client)
    )
    assert deleted.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.parametrize("method", ["patch", "delete"])
async def test_write_missing_book_404(
    db_client: AsyncClient, method: str
) -> None:
    await _signup(db_client, f"writer{method}")
    request = getattr(db_client, method)
    kwargs: dict[str, Any] = {"headers": _csrf_header(db_client)}
    if method == "patch":
        kwargs["json"] = {"name": "x"}
    resp = await request(f"{BOOKS}/{uuid.uuid4()}", **kwargs)
    assert resp.status_code == status.HTTP_404_NOT_FOUND


async def _create(db_client: AsyncClient, name: str) -> None:
    """Create a book by name on the authenticated client."""
    resp = await db_client.post(
        BOOKS, json={"name": name}, headers=_csrf_header(db_client)
    )
    assert resp.status_code == status.HTTP_201_CREATED


async def test_search_matches_name(db_client: AsyncClient) -> None:
    await _signup(db_client, "searcher")
    await _create(db_client, "Fire Giants")
    await _create(db_client, "Frost Spells")

    resp = await db_client.get(BOOKS, params={"search": "giant"})
    assert resp.status_code == status.HTTP_200_OK
    names = [b["name"] for b in resp.json()["data"]]
    assert names == ["Fire Giants"]


async def test_order_by_name_desc(db_client: AsyncClient) -> None:
    await _signup(db_client, "sorter")
    await _create(db_client, "Aaa")
    await _create(db_client, "Zzz")

    resp = await db_client.get(BOOKS, params={"order_by": "name:desc"})
    assert resp.status_code == status.HTTP_200_OK
    names = [b["name"] for b in resp.json()["data"]]
    assert names == ["Zzz", "Aaa"]


async def test_invalid_order_by_422(db_client: AsyncClient) -> None:
    await _signup(db_client, "badsort")
    resp = await db_client.get(BOOKS, params={"order_by": "bogus:asc"})
    assert resp.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT


async def _seed_content(
    db_session: AsyncSession, resource: str, index: int
) -> uuid.UUID:
    """Insert one SRD content row of the given resource type."""
    model, factory, _ = _CONTENT[resource]
    row = model(**factory(index))
    db_session.add(row)
    await db_session.flush()
    await db_session.refresh(row)
    return row.id


async def _new_book(db_client: AsyncClient, name: str = "Curated") -> str:
    """Create a book and return its id."""
    resp = await db_client.post(
        BOOKS, json={"name": name}, headers=_csrf_header(db_client)
    )
    assert resp.status_code == status.HTTP_201_CREATED
    book_id: str = resp.json()["id"]
    return book_id


@pytest.mark.parametrize("resource", ["monsters", "spells", "items"])
async def test_add_list_remove_content(
    db_session: AsyncSession, db_client: AsyncClient, resource: str
) -> None:
    content_id = await _seed_content(db_session, resource, 1)
    await _signup(db_client, f"curator{resource[:1]}")
    book_id = await _new_book(db_client)
    member = f"{BOOKS}/{book_id}/{resource}/{content_id}"
    count_key = _CONTENT[resource][2]

    added = await db_client.put(member, headers=_csrf_header(db_client))
    assert added.status_code == status.HTTP_204_NO_CONTENT
    # a create answering 204 is deprecated (#478), and says so
    assert added.headers["Deprecation"] == DEPRECATION
    assert 'rel="deprecation"' in added.headers["Link"]
    # Adding again is idempotent.
    again = await db_client.put(member, headers=_csrf_header(db_client))
    assert again.status_code == status.HTTP_204_NO_CONTENT
    assert "Deprecation" not in again.headers

    listed = await db_client.get(f"{BOOKS}/{book_id}/{resource}")
    assert listed.status_code == status.HTTP_200_OK
    assert len(listed.json()["data"]) == 1

    detail = await db_client.get(f"{BOOKS}/{book_id}")
    assert detail.json()[count_key] == 1

    removed = await db_client.delete(member, headers=_csrf_header(db_client))
    assert removed.status_code == status.HTTP_204_NO_CONTENT
    # Removing again is idempotent.
    again = await db_client.delete(member, headers=_csrf_header(db_client))
    assert again.status_code == status.HTTP_204_NO_CONTENT
    detail = await db_client.get(f"{BOOKS}/{book_id}")
    assert detail.json()[count_key] == 0


async def test_add_missing_content_404(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "addmissing")
    book_id = await _new_book(db_client)
    resp = await db_client.put(
        f"{BOOKS}/{book_id}/monsters/{uuid.uuid4()}",
        headers=_csrf_header(db_client),
    )
    assert resp.status_code == status.HTTP_404_NOT_FOUND


async def test_add_content_requires_csrf(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    content_id = await _seed_content(db_session, "monsters", 1)
    await _signup(db_client, "addnocsrf")
    book_id = await _new_book(db_client)
    resp = await db_client.put(f"{BOOKS}/{book_id}/monsters/{content_id}")
    assert resp.status_code == status.HTTP_403_FORBIDDEN


async def test_add_to_system_book_forbidden(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    book = await _seed_system_book(db_session)
    content_id = await _seed_content(db_session, "monsters", 1)
    await _signup(db_client, "sysadder")
    resp = await db_client.put(
        f"{BOOKS}/{book.id}/monsters/{content_id}",
        headers=_csrf_header(db_client),
    )
    assert resp.status_code == status.HTTP_403_FORBIDDEN


async def test_list_contents_of_hidden_book_404(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "contentowner")
    book_id = await _new_book(db_client)
    await _signup(db_client, "contentintruder")
    resp = await db_client.get(f"{BOOKS}/{book_id}/monsters")
    assert resp.status_code == status.HTTP_404_NOT_FOUND


async def test_book_contents_search_and_order(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    fire = await _seed_content(db_session, "monsters", 1)
    frost = Monster(
        slug="monster-2",
        source_namespace="srd-5.1",
        name="Frost Worm",
        monster_type="beast",
        content={},
        content_source={},
    )
    db_session.add(frost)
    await db_session.flush()
    await _signup(db_client, "contentsearch")
    book_id = await _new_book(db_client)
    headers = _csrf_header(db_client)
    await db_client.put(f"{BOOKS}/{book_id}/monsters/{fire}", headers=headers)
    await db_client.put(
        f"{BOOKS}/{book_id}/monsters/{frost.id}", headers=headers
    )

    found = await db_client.get(
        f"{BOOKS}/{book_id}/monsters", params={"search": "frost"}
    )
    assert [m["name"] for m in found.json()["data"]] == ["Frost Worm"]

    ordered = await db_client.get(
        f"{BOOKS}/{book_id}/monsters", params={"order_by": "name:desc"}
    )
    assert [m["name"] for m in ordered.json()["data"]] == [
        "Monster 1",
        "Frost Worm",
    ]


async def test_create_book_points_location_at_the_new_book(
    db_client: AsyncClient,
) -> None:
    """A 201 identifies the new book, and the body is its representation."""
    await _signup(db_client, "locator")
    resp = await db_client.post(
        BOOKS, json={"name": "Located"}, headers=_csrf_header(db_client)
    )
    assert resp.status_code == status.HTTP_201_CREATED
    path = f"{BOOKS}/{resp.json()['id']}"
    assert resp.headers["Location"] == path
    assert resp.headers["Content-Location"] == path
    read = await db_client.get(path)
    assert read.status_code == status.HTTP_200_OK
    assert read.json() == resp.json()


# ── merge patch (RFC 7396) ───────────────────────────────────────────────────


async def _merge_patch(
    client: AsyncClient, url: str, patch: object, *, content_type: str
) -> Response:
    return await client.patch(
        url,
        content=json.dumps(patch),
        headers={**_csrf_header(client), "Content-Type": content_type},
    )


async def _book_url(client: AsyncClient, username: str) -> str:
    await _signup(client, username)
    created = await client.post(
        BOOKS,
        json={"name": "Patchable", "description": "before"},
        headers=_csrf_header(client),
    )
    return f"{BOOKS}/{created.json()['id']}"


async def test_merge_patch_updates_a_book(db_client: AsyncClient) -> None:
    url = await _book_url(db_client, "merger")
    resp = await _merge_patch(
        db_client, url, {"name": "After"}, content_type=MERGE_PATCH
    )
    assert resp.status_code == status.HTTP_200_OK
    assert resp.json()["name"] == "After"
    assert resp.json()["description"] == "before"
    assert "Deprecation" not in resp.headers


async def test_merge_patch_null_clears_book_description(
    db_client: AsyncClient,
) -> None:
    url = await _book_url(db_client, "eraser")
    resp = await _merge_patch(
        db_client, url, {"description": None}, content_type=MERGE_PATCH
    )
    assert resp.status_code == status.HTTP_200_OK
    assert resp.json()["description"] is None


@pytest.mark.parametrize("content_type", [MERGE_PATCH, "application/json"])
async def test_null_book_name_is_422_not_500(
    db_client: AsyncClient, content_type: str
) -> None:
    # used to reach the NOT NULL column and fail with an IntegrityError
    url = await _book_url(db_client, f"null{content_type[-4:]}")
    resp = await _merge_patch(
        db_client, url, {"name": None}, content_type=content_type
    )
    assert resp.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert (await db_client.get(url)).json()["name"] == "Patchable"


async def test_plain_json_still_updates_a_book(db_client: AsyncClient) -> None:
    # deprecated, but served until its removal window ends
    url = await _book_url(db_client, "legacy")
    resp = await _merge_patch(
        db_client, url, {"name": "Legacy"}, content_type="application/json"
    )
    assert resp.status_code == status.HTTP_200_OK
    assert resp.json()["name"] == "Legacy"
    # ...and the response says so (#524)
    assert resp.headers["Deprecation"] == DEPRECATION
    assert resp.headers["Sunset"] == SUNSET
    assert 'rel="deprecation"' in resp.headers["Link"]


@pytest.mark.parametrize("content_type", ["text/plain", "application/xml"])
async def test_other_patch_types_are_415(
    db_client: AsyncClient, content_type: str
) -> None:
    url = await _book_url(db_client, f"wrong{content_type[-3:]}")
    resp = await _merge_patch(
        db_client, url, {"name": "x"}, content_type=content_type
    )
    assert resp.status_code == status.HTTP_415_UNSUPPORTED_MEDIA_TYPE
    assert resp.headers["Accept-Patch"] == MERGE_PATCH
    assert (await db_client.get(url)).json()["name"] == "Patchable"


async def test_patch_without_a_content_type_is_415(
    db_client: AsyncClient,
) -> None:
    url = await _book_url(db_client, "untyped")
    resp = await db_client.patch(
        url, content=b'{"name": "x"}', headers=_csrf_header(db_client)
    )
    assert resp.status_code == status.HTTP_415_UNSUPPORTED_MEDIA_TYPE


@pytest.mark.parametrize("resource", ["monsters", "spells", "items"])
async def test_content_link_reads_back(
    db_session: AsyncSession, db_client: AsyncClient, resource: str
) -> None:
    """GET on a link answers 204 while it exists and 404 otherwise."""
    content_id = await _seed_content(db_session, resource, 7)
    await _signup(db_client, f"linkreader{resource[:1]}")
    book_id = await _new_book(db_client)
    link = f"{BOOKS}/{book_id}/{resource}/{content_id}"

    assert (await db_client.get(link)).status_code == status.HTTP_404_NOT_FOUND
    await db_client.put(link, headers=_csrf_header(db_client))
    found = await db_client.get(link)
    assert found.status_code == status.HTTP_204_NO_CONTENT
    assert found.content == b""
    await db_client.delete(link, headers=_csrf_header(db_client))
    assert (await db_client.get(link)).status_code == status.HTTP_404_NOT_FOUND


async def test_content_link_in_a_private_book_is_hidden(
    db_session: AsyncSession, db_client: AsyncClient
) -> None:
    content_id = await _seed_content(db_session, "monsters", 8)
    await _signup(db_client, "linkowner")
    book_id = await _new_book(db_client)
    link = f"{BOOKS}/{book_id}/monsters/{content_id}"
    await db_client.put(link, headers=_csrf_header(db_client))
    # re-signup switches the persisted cookies to a different user
    await _signup(db_client, "linkpeeker")
    assert (await db_client.get(link)).status_code == status.HTTP_404_NOT_FOUND
