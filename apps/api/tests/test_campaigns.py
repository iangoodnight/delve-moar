"""Endpoint tests for the campaigns API (#176, ADR 0011/0014).

httpx persists cookies per client, so the session + CSRF cookies set at
signup carry into later requests. Multi-user cases use a second client (its
own cookie jar) against the same app and shared test transaction; members
are seeded directly since the invite flow lands in a follow-up.
"""

import json
import uuid

from fastapi import status
from httpx import ASGITransport, AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.main import app
from app.merge_patch import MERGE_PATCH
from app.models import Book, CampaignMember, User

CAMPAIGNS = "/v1/campaigns"
BOOKS = "/v1/books"


def _csrf(client: AsyncClient) -> dict[str, str]:
    return {"X-CSRF-Token": client.cookies[settings.csrf_cookie_name]}


async def _merge_patch(
    client: AsyncClient, url: str, patch: object
) -> Response:
    """PATCH a JSON Merge Patch document, with the CSRF header."""
    return await client.patch(
        url,
        content=json.dumps(patch),
        headers={**_csrf(client), "Content-Type": MERGE_PATCH},
    )


async def _signup(client: AsyncClient, username: str) -> None:
    resp = await client.post(
        "/v1/auth/signup",
        json={
            "username": username,
            "email": f"{username}@example.com",
            "password": "supersecret",
        },
    )
    assert resp.status_code == status.HTTP_201_CREATED


async def _create(client: AsyncClient, name: str) -> dict[str, object]:
    resp = await client.post(
        CAMPAIGNS, json={"name": name}, headers=_csrf(client)
    )
    assert resp.status_code == status.HTTP_201_CREATED
    body: dict[str, object] = resp.json()
    return body


async def _create_book(client: AsyncClient, name: str) -> str:
    resp = await client.post(BOOKS, json={"name": name}, headers=_csrf(client))
    assert resp.status_code == status.HTTP_201_CREATED
    book_id: str = resp.json()["id"]
    return book_id


async def test_list_requires_auth(db_client: AsyncClient) -> None:
    resp = await db_client.get(CAMPAIGNS)
    assert resp.status_code == status.HTTP_401_UNAUTHORIZED


async def test_create_sets_owner_and_counts(db_client: AsyncClient) -> None:
    await _signup(db_client, "dungeonmaster")
    body = await _create(db_client, "Curse of Strahd")
    assert body["name"] == "Curse of Strahd"
    assert body["role"] == "owner"
    assert body["owner"] == {"username": "dungeonmaster"}
    assert body["memberCount"] == 0
    assert body["bookCount"] == 0


async def test_list_shows_owned_campaigns(db_client: AsyncClient) -> None:
    await _signup(db_client, "lister")
    await _create(db_client, "Alpha")
    await _create(db_client, "Beta")
    resp = await db_client.get(CAMPAIGNS)
    assert resp.status_code == status.HTTP_200_OK
    names = {row["name"] for row in resp.json()["data"]}
    assert names == {"Alpha", "Beta"}


async def test_update_campaign(db_client: AsyncClient) -> None:
    await _signup(db_client, "editor")
    campaign_id = (await _create(db_client, "Draft"))["id"]
    resp = await _merge_patch(
        db_client,
        f"{CAMPAIGNS}/{campaign_id}",
        {"name": "Final", "description": "ready"},
    )
    assert resp.status_code == status.HTTP_200_OK
    assert resp.json()["name"] == "Final"
    assert resp.json()["description"] == "ready"


async def test_delete_campaign(db_client: AsyncClient) -> None:
    await _signup(db_client, "remover")
    campaign_id = (await _create(db_client, "Doomed"))["id"]
    deleted = await db_client.delete(
        f"{CAMPAIGNS}/{campaign_id}", headers=_csrf(db_client)
    )
    assert deleted.status_code == status.HTTP_204_NO_CONTENT
    assert (
        await db_client.get(f"{CAMPAIGNS}/{campaign_id}")
    ).status_code == status.HTTP_404_NOT_FOUND


async def test_stranger_cannot_see_or_modify_campaign(
    db_client: AsyncClient,
) -> None:
    # a campaign a user neither owns nor belongs to is 404 (never 403), so its
    # existence is not revealed
    await _signup(db_client, "ownerdm")
    campaign_id = (await _create(db_client, "Private Game"))["id"]
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as stranger:
        await _signup(stranger, "outsider")
        assert (
            await stranger.get(f"{CAMPAIGNS}/{campaign_id}")
        ).status_code == status.HTTP_404_NOT_FOUND
        assert (
            await _merge_patch(
                stranger,
                f"{CAMPAIGNS}/{campaign_id}",
                {"name": "hijacked"},
            )
        ).status_code == status.HTTP_404_NOT_FOUND
        assert (
            await stranger.delete(
                f"{CAMPAIGNS}/{campaign_id}", headers=_csrf(stranger)
            )
        ).status_code == status.HTTP_404_NOT_FOUND


async def test_member_can_read_but_not_modify(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    await _signup(db_client, "campaignowner")
    campaign_id = (await _create(db_client, "Shared Game"))["id"]
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as member:
        await _signup(member, "player")
        player_id = await db_session.scalar(
            select(User.id).where(User.username == "player")
        )
        db_session.add(
            CampaignMember(
                campaign_id=uuid.UUID(str(campaign_id)), user_id=player_id
            )
        )
        await db_session.flush()

        got = await member.get(f"{CAMPAIGNS}/{campaign_id}")
        assert got.status_code == status.HTTP_200_OK
        assert got.json()["role"] == "member"
        assert got.json()["owner"] == {"username": "campaignowner"}
        # a member is not the owner -> owner-only write is forbidden
        patched = await _merge_patch(
            member,
            f"{CAMPAIGNS}/{campaign_id}",
            {"name": "nope"},
        )
        assert patched.status_code == status.HTTP_403_FORBIDDEN


async def test_member_reads_the_campaign_books_as_a_reader(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    await _signup(db_client, "shelfdm")
    campaign_id = str((await _create(db_client, "Shared Shelf"))["id"])
    book_id = await _create_book(db_client, "Lore")
    assert (
        await db_client.put(
            f"{CAMPAIGNS}/{campaign_id}/books/{book_id}",
            headers=_csrf(db_client),
        )
    ).status_code == status.HTTP_201_CREATED
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as member:
        await _signup(member, "shelfreader")
        reader_id = await db_session.scalar(
            select(User.id).where(User.username == "shelfreader")
        )
        db_session.add(
            CampaignMember(
                campaign_id=uuid.UUID(campaign_id), user_id=reader_id
            )
        )
        await db_session.flush()

        listed = await member.get(f"{CAMPAIGNS}/{campaign_id}/books")
        assert listed.status_code == status.HTTP_200_OK
        assert [(b["role"], b["owner"]) for b in listed.json()["data"]] == [
            ("reader", {"username": "shelfdm"})
        ]


async def test_enable_list_and_disable_book(db_client: AsyncClient) -> None:
    await _signup(db_client, "curator")
    campaign_id = (await _create(db_client, "With Books"))["id"]
    book_id = await _create_book(db_client, "My Homebrew")

    enabled = await db_client.put(
        f"{CAMPAIGNS}/{campaign_id}/books/{book_id}", headers=_csrf(db_client)
    )
    # 201 when the PUT creates the link (RFC 9110 9.3.4)
    assert enabled.status_code == status.HTTP_201_CREATED
    assert enabled.content == b""
    # idempotent: an existing link answers 204
    assert (
        await db_client.put(
            f"{CAMPAIGNS}/{campaign_id}/books/{book_id}",
            headers=_csrf(db_client),
        )
    ).status_code == status.HTTP_204_NO_CONTENT

    listed = await db_client.get(f"{CAMPAIGNS}/{campaign_id}/books")
    assert listed.status_code == status.HTTP_200_OK
    assert [b["id"] for b in listed.json()["data"]] == [book_id]
    assert listed.json()["data"][0]["role"] == "owner"

    detail = await db_client.get(f"{CAMPAIGNS}/{campaign_id}")
    assert detail.json()["bookCount"] == 1

    disabled = await db_client.delete(
        f"{CAMPAIGNS}/{campaign_id}/books/{book_id}", headers=_csrf(db_client)
    )
    assert disabled.status_code == status.HTTP_204_NO_CONTENT
    empty = await db_client.get(f"{CAMPAIGNS}/{campaign_id}/books")
    assert empty.json()["data"] == []


async def test_cannot_enable_a_book_you_do_not_own(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    # the SRD system book is public but not the user's -> 403 (own books only)
    system = Book(
        owner_id=None,
        name="SRD 5.1",
        slug="srd-5.1",
        description="System book.",
        is_public=True,
        is_system=True,
    )
    db_session.add(system)
    await db_session.flush()
    await _signup(db_client, "sharer")
    campaign_id = (await _create(db_client, "Game"))["id"]
    resp = await db_client.put(
        f"{CAMPAIGNS}/{campaign_id}/books/{system.id}",
        headers=_csrf(db_client),
    )
    assert resp.status_code == status.HTTP_403_FORBIDDEN


async def test_cannot_enable_book_on_someone_elses_campaign(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "gameowner")
    campaign_id = (await _create(db_client, "Not Yours"))["id"]
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as other:
        await _signup(other, "intruder")
        book_id = await _create_book(other, "Intruder's Book")
        # the campaign is not readable to the intruder -> 404, existence hidden
        resp = await other.put(
            f"{CAMPAIGNS}/{campaign_id}/books/{book_id}",
            headers=_csrf(other),
        )
        assert resp.status_code == status.HTTP_404_NOT_FOUND


async def test_create_points_location_at_the_new_campaign(
    db_client: AsyncClient,
) -> None:
    """A 201 identifies the new campaign, and the body is its representation."""
    await _signup(db_client, "locator")
    resp = await db_client.post(
        CAMPAIGNS, json={"name": "Located"}, headers=_csrf(db_client)
    )
    assert resp.status_code == status.HTTP_201_CREATED
    path = f"{CAMPAIGNS}/{resp.json()['id']}"
    assert resp.headers["Location"] == path
    assert resp.headers["Content-Location"] == path
    read = await db_client.get(path)
    assert read.status_code == status.HTTP_200_OK
    assert read.json() == resp.json()


# ── merge patch (RFC 7396) ───────────────────────────────────────────────────


async def test_merge_patch_null_clears_description(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "clearer")
    created = await db_client.post(
        CAMPAIGNS,
        json={"name": "Keep", "description": "drop me"},
        headers=_csrf(db_client),
    )
    url = f"{CAMPAIGNS}/{created.json()['id']}"
    resp = await _merge_patch(db_client, url, {"description": None})
    assert resp.status_code == status.HTTP_200_OK
    assert resp.json()["description"] is None
    assert resp.json()["name"] == "Keep"


async def test_merge_patch_cannot_null_the_name(db_client: AsyncClient) -> None:
    await _signup(db_client, "nuller")
    url = f"{CAMPAIGNS}/{(await _create(db_client, 'Named'))['id']}"
    resp = await _merge_patch(db_client, url, {"name": None})
    assert resp.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert (await db_client.get(url)).json()["name"] == "Named"


async def test_merge_patch_rejects_unknown_members(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "strict")
    url = f"{CAMPAIGNS}/{(await _create(db_client, 'Strict'))['id']}"
    resp = await _merge_patch(db_client, url, {"name": "x", "color": "red"})
    assert resp.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert (await db_client.get(url)).json()["name"] == "Strict"


async def test_merge_patch_must_be_an_object(db_client: AsyncClient) -> None:
    await _signup(db_client, "arrays")
    url = f"{CAMPAIGNS}/{(await _create(db_client, 'Object'))['id']}"
    resp = await _merge_patch(db_client, url, ["name", "x"])
    assert resp.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT


async def test_patch_rejects_plain_json_with_415(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "plain")
    url = f"{CAMPAIGNS}/{(await _create(db_client, 'Plain'))['id']}"
    resp = await db_client.patch(
        url, json={"name": "x"}, headers=_csrf(db_client)
    )
    assert resp.status_code == status.HTTP_415_UNSUPPORTED_MEDIA_TYPE
    assert resp.headers["Accept-Patch"] == MERGE_PATCH
    assert resp.json()["errorCode"] == "UNSUPPORTED_MEDIA_TYPE"
    assert (await db_client.get(url)).json()["name"] == "Plain"


async def test_campaign_book_link_reads_back(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    await _signup(db_client, "linker")
    campaign_id = str((await _create(db_client, "Linked"))["id"])
    book_id = await _create_book(db_client, "Linked Book")
    link = f"{CAMPAIGNS}/{campaign_id}/books/{book_id}"

    assert (await db_client.get(link)).status_code == status.HTTP_404_NOT_FOUND
    created = await db_client.put(link, headers=_csrf(db_client))
    assert created.status_code == status.HTTP_201_CREATED
    assert created.headers["Location"] == link
    assert "Content-Location" not in created.headers
    found = await db_client.get(link)
    assert found.status_code == status.HTTP_204_NO_CONTENT
    assert found.content == b""

    async with (
        AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as member,
        AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as stranger,
    ):
        await _signup(member, "linkmember")
        await _signup(stranger, "linkstranger")
        user = await db_session.scalar(
            select(User).where(User.username == "linkmember")
        )
        assert user is not None
        db_session.add(
            CampaignMember(campaign_id=uuid.UUID(campaign_id), user_id=user.id)
        )
        await db_session.flush()
        # members read links like the rest of the campaign; strangers 404
        assert (
            await member.get(link)
        ).status_code == status.HTTP_204_NO_CONTENT
        assert (
            await stranger.get(link)
        ).status_code == status.HTTP_404_NOT_FOUND

    assert (
        await db_client.delete(link, headers=_csrf(db_client))
    ).status_code == status.HTTP_204_NO_CONTENT
    assert (await db_client.get(link)).status_code == status.HTTP_404_NOT_FOUND
