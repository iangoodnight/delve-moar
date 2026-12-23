"""Endpoint tests for campaign invites + membership (#176).

Covers the membership lifecycle end to end: invite by handle -> accept ->
member reads a campaign-enabled book; plus decline, revoke, remove, leave, the
conflict guards, and the non-leak invariants (a handle is never turned into an
email oracle, and one user cannot act on another's invite).

httpx persists cookies per client, so the session + CSRF cookies set at signup
carry into later requests. Multi-user cases use a second client (its own cookie
jar) against the same app and shared test transaction.
"""

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import status
from httpx import ASGITransport, AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.main import app
from app.models import CampaignInvite, CampaignMember, User

CAMPAIGNS = "/v1/campaigns"
BOOKS = "/v1/books"
INVITES = "/v1/campaign-invites"


def _csrf(client: AsyncClient) -> dict[str, str]:
    return {"X-CSRF-Token": client.cookies[settings.csrf_cookie_name]}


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


async def _create_campaign(client: AsyncClient, name: str) -> str:
    resp = await client.post(
        CAMPAIGNS, json={"name": name}, headers=_csrf(client)
    )
    assert resp.status_code == status.HTTP_201_CREATED
    campaign_id: str = resp.json()["id"]
    return campaign_id


async def _create_book(client: AsyncClient, name: str) -> str:
    resp = await client.post(BOOKS, json={"name": name}, headers=_csrf(client))
    assert resp.status_code == status.HTTP_201_CREATED
    book_id: str = resp.json()["id"]
    return book_id


async def _invite(
    client: AsyncClient, campaign_id: str, handle: str
) -> Response:
    return await client.post(
        f"{CAMPAIGNS}/{campaign_id}/invites",
        json={"handle": handle},
        headers=_csrf(client),
    )


async def _accept(
    client: AsyncClient, campaign_id: str, invite_id: str
) -> Response:
    """Accept an invite by joining the campaign's member collection."""
    return await client.post(
        f"{CAMPAIGNS}/{campaign_id}/members",
        json={"inviteId": invite_id},
        headers=_csrf(client),
    )


async def _decline(client: AsyncClient, invite_id: str) -> Response:
    """Delete an invite: a decline by the invitee, a revoke by the owner."""
    return await client.delete(f"{INVITES}/{invite_id}", headers=_csrf(client))


def _second_client() -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


async def _signup_other(username: str) -> None:
    """Register a user via a throwaway client (shares the test transaction)."""
    async with _second_client() as other:
        await _signup(other, username)


# ── full lifecycle ───────────────────────────────────────────────────────────


async def test_invite_accept_makes_member_and_grants_book_read(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "thedm")
    campaign_id = await _create_campaign(db_client, "Curse of Strahd")
    # a private book the DM owns, enabled on the campaign
    book_id = await _create_book(db_client, "DM Notes")
    assert (
        await db_client.put(
            f"{CAMPAIGNS}/{campaign_id}/books/{book_id}",
            headers=_csrf(db_client),
        )
    ).status_code == status.HTTP_201_CREATED

    async with _second_client() as player:
        await _signup(player, "player")
        # before joining, the DM's private book is hidden (404, not 403)
        assert (
            await player.get(f"{BOOKS}/{book_id}")
        ).status_code == status.HTTP_404_NOT_FOUND

        invited = await _invite(db_client, campaign_id, "player")
        assert invited.status_code == status.HTTP_201_CREATED
        assert invited.json()["invitee"] == {"username": "player"}

        # the invitee sees the invite with the campaign + owner handle
        listed = await player.get(INVITES)
        assert listed.status_code == status.HTTP_200_OK
        rows = listed.json()
        assert len(rows) == 1
        assert rows[0]["campaignName"] == "Curse of Strahd"
        assert rows[0]["owner"] == {"username": "thedm"}
        invite_id = rows[0]["id"]

        accepted = await _accept(player, campaign_id, invite_id)
        assert accepted.status_code == status.HTTP_201_CREATED
        member_path = f"{CAMPAIGNS}/{campaign_id}/members/player"
        assert accepted.headers["Location"] == member_path
        assert accepted.headers["Content-Location"] == member_path
        assert accepted.json()["user"] == {"username": "player"}
        # the membership reads back for the member and the owner
        assert (await player.get(member_path)).json() == accepted.json()
        assert (await db_client.get(member_path)).json() == accepted.json()

        # now a member: reads the campaign as a member and the enabled book
        got = await player.get(f"{CAMPAIGNS}/{campaign_id}")
        assert got.status_code == status.HTTP_200_OK
        assert got.json()["role"] == "member"
        assert (
            await player.get(f"{BOOKS}/{book_id}")
        ).status_code == status.HTTP_200_OK
        # the invite is consumed
        assert (await player.get(INVITES)).json() == []
        # and the DM's member count reflects it
        assert (await db_client.get(f"{CAMPAIGNS}/{campaign_id}")).json()[
            "memberCount"
        ] == 1


async def test_decline_leaves_no_membership(db_client: AsyncClient) -> None:
    await _signup(db_client, "owner")
    campaign_id = await _create_campaign(db_client, "Declined Game")
    async with _second_client() as player:
        await _signup(player, "decliner")
        invite_id = (await _invite(db_client, campaign_id, "decliner")).json()[
            "id"
        ]
        declined = await _decline(player, invite_id)
        assert declined.status_code == status.HTTP_204_NO_CONTENT
        assert (await player.get(INVITES)).json() == []
        # not a member -> the private campaign is 404 to them
        assert (
            await player.get(f"{CAMPAIGNS}/{campaign_id}")
        ).status_code == status.HTTP_404_NOT_FOUND


async def test_owner_lists_and_revokes_invite(db_client: AsyncClient) -> None:
    await _signup(db_client, "lister")
    campaign_id = await _create_campaign(db_client, "Managed Game")
    async with _second_client() as invitee:
        await _signup(invitee, "guest")
        invite_id = (await _invite(db_client, campaign_id, "guest")).json()[
            "id"
        ]
        # owner sees the pending invite in the roster of invites
        pending = await db_client.get(f"{CAMPAIGNS}/{campaign_id}/invites")
        assert pending.status_code == status.HTTP_200_OK
        assert [i["invitee"] for i in pending.json()] == [{"username": "guest"}]

        # the owner revokes at the invite's own URI
        revoked = await _decline(db_client, invite_id)
        assert revoked.status_code == status.HTTP_204_NO_CONTENT
        assert (
            await db_client.get(f"{CAMPAIGNS}/{campaign_id}/invites")
        ).json() == []
        # the invitee no longer sees it
        assert (await invitee.get(INVITES)).json() == []


async def test_roster_lists_members_by_handle(db_client: AsyncClient) -> None:
    await _signup(db_client, "thegm")
    campaign_id = await _create_campaign(db_client, "Table")
    async with _second_client() as player:
        await _signup(player, "rogue")
        invite_id = (await _invite(db_client, campaign_id, "rogue")).json()[
            "id"
        ]
        await _accept(player, campaign_id, invite_id)

        roster = await db_client.get(f"{CAMPAIGNS}/{campaign_id}/members")
        assert roster.status_code == status.HTTP_200_OK
        body = roster.json()
        assert [m["user"] for m in body] == [{"username": "rogue"}]
        assert "joinedAt" in body[0]
        # a member can read the roster too
        assert (
            await player.get(f"{CAMPAIGNS}/{campaign_id}/members")
        ).status_code == status.HTTP_200_OK


async def test_owner_removes_member_revokes_access(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "boss")
    campaign_id = await _create_campaign(db_client, "Fire Me")
    book_id = await _create_book(db_client, "Secrets")
    await db_client.put(
        f"{CAMPAIGNS}/{campaign_id}/books/{book_id}", headers=_csrf(db_client)
    )
    async with _second_client() as player:
        await _signup(player, "fired")
        invite_id = (await _invite(db_client, campaign_id, "fired")).json()[
            "id"
        ]
        await _accept(player, campaign_id, invite_id)
        assert (
            await player.get(f"{BOOKS}/{book_id}")
        ).status_code == status.HTTP_200_OK

        removed = await db_client.delete(
            f"{CAMPAIGNS}/{campaign_id}/members/fired", headers=_csrf(db_client)
        )
        assert removed.status_code == status.HTTP_204_NO_CONTENT
        # access revoked with membership
        assert (
            await player.get(f"{BOOKS}/{book_id}")
        ).status_code == status.HTTP_404_NOT_FOUND
        assert (
            await player.get(f"{CAMPAIGNS}/{campaign_id}")
        ).status_code == status.HTTP_404_NOT_FOUND
        # idempotent
        assert (
            await db_client.delete(
                f"{CAMPAIGNS}/{campaign_id}/members/fired",
                headers=_csrf(db_client),
            )
        ).status_code == status.HTTP_204_NO_CONTENT


async def test_member_can_leave_campaign(db_client: AsyncClient) -> None:
    await _signup(db_client, "host")
    campaign_id = await _create_campaign(db_client, "Leaveable")
    async with _second_client() as player:
        await _signup(player, "leaver")
        invite_id = (await _invite(db_client, campaign_id, "leaver")).json()[
            "id"
        ]
        await _accept(player, campaign_id, invite_id)
        # the member removes themselves by their own handle
        left = await player.delete(
            f"{CAMPAIGNS}/{campaign_id}/members/leaver", headers=_csrf(player)
        )
        assert left.status_code == status.HTTP_204_NO_CONTENT
        assert (
            await player.get(f"{CAMPAIGNS}/{campaign_id}")
        ).status_code == status.HTTP_404_NOT_FOUND


# ── guards / conflicts ───────────────────────────────────────────────────────


async def test_cannot_invite_yourself(db_client: AsyncClient) -> None:
    await _signup(db_client, "solo")
    campaign_id = await _create_campaign(db_client, "Alone")
    resp = await _invite(db_client, campaign_id, "solo")
    assert resp.status_code == status.HTTP_400_BAD_REQUEST
    assert resp.json()["errorCode"] == "CANNOT_INVITE_SELF"


async def test_cannot_invite_existing_member(db_client: AsyncClient) -> None:
    await _signup(db_client, "chief")
    campaign_id = await _create_campaign(db_client, "Full")
    async with _second_client() as player:
        await _signup(player, "already")
        invite_id = (await _invite(db_client, campaign_id, "already")).json()[
            "id"
        ]
        await _accept(player, campaign_id, invite_id)
        resp = await _invite(db_client, campaign_id, "already")
        assert resp.status_code == status.HTTP_409_CONFLICT
        assert resp.json()["errorCode"] == "ALREADY_MEMBER"


async def test_duplicate_invite_conflicts(db_client: AsyncClient) -> None:
    await _signup(db_client, "repeat")
    campaign_id = await _create_campaign(db_client, "Twice")
    await _signup_other("duptarget")
    first = await _invite(db_client, campaign_id, "duptarget")
    assert first.status_code == status.HTTP_201_CREATED
    second = await _invite(db_client, campaign_id, "duptarget")
    assert second.status_code == status.HTTP_409_CONFLICT
    assert second.json()["errorCode"] == "ALREADY_INVITED"


async def test_invite_unknown_handle_is_404(db_client: AsyncClient) -> None:
    await _signup(db_client, "seeker")
    campaign_id = await _create_campaign(db_client, "Search")
    resp = await _invite(db_client, campaign_id, "ghost")
    assert resp.status_code == status.HTTP_404_NOT_FOUND


async def test_only_owner_can_invite(db_client: AsyncClient) -> None:
    await _signup(db_client, "realowner")
    campaign_id = await _create_campaign(db_client, "Owned")
    await _signup_other("targetuser")
    async with _second_client() as stranger:
        await _signup(stranger, "nosy")
        # a stranger cannot even see the campaign -> 404 (existence hidden)
        resp = await _invite(stranger, campaign_id, "targetuser")
        assert resp.status_code == status.HTTP_404_NOT_FOUND


async def test_member_cannot_invite_or_remove_others(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "captain")
    campaign_id = await _create_campaign(db_client, "Crew")
    await _signup_other("victim")
    async with _second_client() as member:
        await _signup(member, "crewmate")
        invite_id = (await _invite(db_client, campaign_id, "crewmate")).json()[
            "id"
        ]
        await _accept(member, campaign_id, invite_id)
        # a member is readable but not the owner -> owner-only invite is 403
        assert (
            await _invite(member, campaign_id, "victim")
        ).status_code == status.HTTP_403_FORBIDDEN
        # a member cannot remove another handle (only themselves) -> 403
        assert (
            await member.delete(
                f"{CAMPAIGNS}/{campaign_id}/members/captain",
                headers=_csrf(member),
            )
        ).status_code == status.HTTP_403_FORBIDDEN


# ── non-leak / auth ──────────────────────────────────────────────────────────


async def test_cannot_act_on_another_users_invite(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "inviter")
    campaign_id = await _create_campaign(db_client, "Private Invite")
    async with _second_client() as invitee, _second_client() as attacker:
        await _signup(invitee, "target")
        await _signup(attacker, "attacker")
        invite_id = (await _invite(db_client, campaign_id, "target")).json()[
            "id"
        ]
        # someone else's invite id is an indistinguishable 404
        assert (
            await _accept(attacker, campaign_id, invite_id)
        ).status_code == status.HTTP_404_NOT_FOUND
        assert (
            await _decline(attacker, invite_id)
        ).status_code == status.HTTP_404_NOT_FOUND
        # the real invitee's invite still stands
        assert len((await invitee.get(INVITES)).json()) == 1


async def test_invite_views_expose_only_public_handle(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "dungeon")
    campaign_id = await _create_campaign(db_client, "No Email Leak")
    async with _second_client() as invitee:
        await _signup(invitee, "private")
        created = (await _invite(db_client, campaign_id, "private")).json()
        # owner-facing invite carries the handle, never the email or user id
        assert created["invitee"] == {"username": "private"}
        assert "email" not in str(created)
        # invitee-facing view carries only the owner's handle
        row = (await invitee.get(INVITES)).json()[0]
        assert row["owner"] == {"username": "dungeon"}
        assert "email" not in str(row)


async def test_invite_endpoints_require_auth(db_client: AsyncClient) -> None:
    # the invitee list requires a session (no CSRF gate on a GET)
    assert (
        await db_client.get(INVITES)
    ).status_code == status.HTTP_401_UNAUTHORIZED
    await _signup(db_client, "authed")
    campaign_id = await _create_campaign(db_client, "Auth")
    async with _second_client() as anon:
        # a cookieless mutation is stopped by the CSRF gate (403) before the
        # auth check runs -- the same posture as every other write endpoint
        assert (
            await anon.post(
                f"{CAMPAIGNS}/{campaign_id}/invites", json={"handle": "xyz"}
            )
        ).status_code == status.HTTP_403_FORBIDDEN


# ── expiry ───────────────────────────────────────────────────────────────────


async def test_expired_invite_is_hidden_and_unacceptable(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    await _signup(db_client, "timed")
    campaign_id = await _create_campaign(db_client, "Expiring")
    async with _second_client() as player:
        await _signup(player, "latecomer")
        invite_id = (await _invite(db_client, campaign_id, "latecomer")).json()[
            "id"
        ]
        # force the invite to have already lapsed
        invite = await db_session.scalar(select(CampaignInvite))
        assert invite is not None
        invite.expires_at = datetime.now(UTC) - timedelta(days=1)
        await db_session.flush()

        # gone from the invitee's list and unacceptable
        assert (await player.get(INVITES)).json() == []
        assert (
            await _accept(player, campaign_id, invite_id)
        ).status_code == status.HTTP_404_NOT_FOUND
        # re-inviting the same user refreshes the lapsed invite (201, not 409)
        again = await _invite(db_client, campaign_id, "latecomer")
        assert again.status_code == status.HTTP_201_CREATED
        assert len((await player.get(INVITES)).json()) == 1


# ── reading one invite ───────────────────────────────────────────────────────


async def test_invite_location_reads_back_for_owner_and_invitee(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "host")
    campaign_id = await _create_campaign(db_client, "Readable Invite")
    async with _second_client() as invitee:
        await _signup(invitee, "guest")
        created = await _invite(db_client, campaign_id, "guest")
        assert created.status_code == status.HTTP_201_CREATED
        path = f"{INVITES}/{created.json()['id']}"
        assert created.headers["Location"] == path
        assert created.headers["Content-Location"] == path
        # the owner and the invitee both read the same representation
        owner_view = await db_client.get(path)
        assert owner_view.status_code == status.HTTP_200_OK
        assert owner_view.json() == created.json()
        invitee_view = await invitee.get(path)
        assert invitee_view.status_code == status.HTTP_200_OK
        assert invitee_view.json() == created.json()


async def test_invite_is_hidden_from_everyone_else(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "keeper")
    campaign_id = await _create_campaign(db_client, "Hidden Invite")
    async with _second_client() as invitee, _second_client() as stranger:
        await _signup(invitee, "chosen")
        await _signup(stranger, "nosy")
        invite_id = (await _invite(db_client, campaign_id, "chosen")).json()[
            "id"
        ]
        # a stranger's view matches an unknown id: an indistinguishable 404
        assert (
            await stranger.get(f"{INVITES}/{invite_id}")
        ).status_code == status.HTTP_404_NOT_FOUND
        unknown = "00000000-0000-0000-0000-000000000000"
        assert (
            await stranger.get(f"{INVITES}/{unknown}")
        ).status_code == status.HTTP_404_NOT_FOUND
        # and it still needs a session
        async with _second_client() as anon:
            assert (
                await anon.get(f"{INVITES}/{invite_id}")
            ).status_code == status.HTTP_401_UNAUTHORIZED


async def test_expired_invite_does_not_read_back(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    await _signup(db_client, "clock")
    campaign_id = await _create_campaign(db_client, "Lapsed Invite")
    async with _second_client() as player:
        await _signup(player, "tardy")
        invite_id = (await _invite(db_client, campaign_id, "tardy")).json()[
            "id"
        ]
        invite = await db_session.scalar(select(CampaignInvite))
        assert invite is not None
        invite.expires_at = datetime.now(UTC) - timedelta(days=1)
        await db_session.flush()
        path = f"{INVITES}/{invite_id}"
        assert (
            await db_client.get(path)
        ).status_code == status.HTTP_404_NOT_FOUND
        assert (await player.get(path)).status_code == status.HTTP_404_NOT_FOUND


# ── joining and the invite's URI ─────────────────────────────────────────────


async def test_invite_for_another_campaign_cannot_join_this_one(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "twotables")
    first = await _create_campaign(db_client, "First Table")
    second = await _create_campaign(db_client, "Second Table")
    async with _second_client() as player:
        await _signup(player, "wanderer")
        invite_id = (await _invite(db_client, first, "wanderer")).json()["id"]
        # an invite to one campaign is a 404 against another's members
        assert (
            await _accept(player, second, invite_id)
        ).status_code == status.HTTP_404_NOT_FOUND
        # and still works where it belongs
        assert (
            await _accept(player, first, invite_id)
        ).status_code == status.HTTP_201_CREATED


async def test_joining_as_an_existing_member_is_200(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    await _signup(db_client, "rejoin")
    campaign_id = await _create_campaign(db_client, "Again")
    async with _second_client() as player:
        await _signup(player, "returner")
        invite_id = (await _invite(db_client, campaign_id, "returner")).json()[
            "id"
        ]
        # a membership that appeared after the invite was sent
        user = await db_session.scalar(
            select(User).where(User.username == "returner")
        )
        assert user is not None
        db_session.add(
            CampaignMember(campaign_id=uuid.UUID(campaign_id), user_id=user.id)
        )
        await db_session.flush()

        resp = await _accept(player, campaign_id, invite_id)
        assert resp.status_code == status.HTTP_200_OK
        assert "Location" not in resp.headers
        assert resp.headers["Content-Location"] == (
            f"{CAMPAIGNS}/{campaign_id}/members/returner"
        )
        # the invite is spent either way
        assert (await player.get(INVITES)).json() == []


async def test_member_reads_are_scoped_to_the_campaign(
    db_client: AsyncClient,
) -> None:
    await _signup(db_client, "rostered")
    campaign_id = await _create_campaign(db_client, "Scoped")
    async with _second_client() as stranger:
        await _signup(stranger, "outsider")
        # not a member, so the handle is a 404
        path = f"{CAMPAIGNS}/{campaign_id}/members/outsider"
        assert (
            await db_client.get(path)
        ).status_code == status.HTTP_404_NOT_FOUND
        # and the campaign is unreadable to a stranger
        assert (
            await stranger.get(path)
        ).status_code == status.HTTP_404_NOT_FOUND


async def test_verb_routes_are_gone(db_client: AsyncClient) -> None:
    await _signup(db_client, "oldroutes")
    campaign_id = await _create_campaign(db_client, "Old Routes")
    async with _second_client() as player:
        await _signup(player, "oldplayer")
        invite_id = (await _invite(db_client, campaign_id, "oldplayer")).json()[
            "id"
        ]
        for action in ("accept", "decline"):
            resp = await player.post(
                f"{INVITES}/{invite_id}/{action}", headers=_csrf(player)
            )
            assert resp.status_code == status.HTTP_404_NOT_FOUND, action
        old_revoke = await db_client.delete(
            f"{CAMPAIGNS}/{campaign_id}/invites/{invite_id}",
            headers=_csrf(db_client),
        )
        assert old_revoke.status_code == status.HTTP_404_NOT_FOUND
