"""Homebrew: how it is stored, who may read it, and where that shows.

ADR 0019's read rule: a user may read an entry if it is SRD content, if they
own it, or if it is in a book its owner owns and the user may read. The
first tests check the storage under the rule, then the rule itself, reader
by reader. The rest go through every book route that shows content, since a
route that forgets the rule is how homebrew would leak.

No route creates homebrew yet (#178), so the tests insert it directly.
"""

import uuid
from collections.abc import AsyncGenerator, Awaitable, Callable
from dataclasses import dataclass

import pytest
from fastapi import status
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.authz import (
    ITEM_LINK,
    MONSTER_LINK,
    SPELL_LINK,
    BookLink,
    readable_content_predicate,
)
from app.config import settings
from app.main import app
from app.models import (
    Book,
    Campaign,
    CampaignBook,
    CampaignMember,
    Item,
    Monster,
    Spell,
    User,
)

LINKS = {"monsters": MONSTER_LINK, "spells": SPELL_LINK, "items": ITEM_LINK}
COUNTS = {
    "monsters": "monsterCount",
    "spells": "spellCount",
    "items": "itemCount",
}


def _entry(
    link: BookLink, name: str, owner: User | None = None
) -> Monster | Spell | Item:
    """Build an entry: homebrew when it has an owner, else SRD content."""
    entry: Monster | Spell | Item = link.content(
        slug=name,
        name=name,
        owner_id=owner.id if owner else None,
        source_namespace=f"user:{owner.id}" if owner else "srd-5.1",
        content={},
        content_source={},
    )
    return entry


async def _add_user(db: AsyncSession, username: str) -> User:
    user = User(
        username=username,
        email=f"{username}@example.com",
        password_hash="x",
    )
    db.add(user)
    await db.flush()
    return user


# ── storage ──────────────────────────────────────────────────────────────────


@pytest.mark.parametrize("resource", LINKS)
async def test_owner_and_namespace_have_to_agree(
    db_session: AsyncSession, resource: str
) -> None:
    owner = await _add_user(db_session, "owner")
    other = await _add_user(db_session, "other")
    homebrew, someone_elses = f"user:{owner.id}", f"user:{other.id}"
    for owner_id, namespace, allowed in (
        (None, "srd-5.1", True),
        (owner.id, homebrew, True),
        (None, homebrew, False),
        (owner.id, "srd-5.1", False),
        (owner.id, someone_elses, False),
    ):
        row = _entry(LINKS[resource], "entry")
        row.owner_id, row.source_namespace = owner_id, namespace
        savepoint = await db_session.begin_nested()
        db_session.add(row)
        if allowed:
            await db_session.flush()
        else:
            with pytest.raises(IntegrityError, match="owner_namespace"):
                await db_session.flush()
        await savepoint.rollback()


@pytest.mark.parametrize("resource", LINKS)
async def test_deleting_a_user_deletes_their_homebrew(
    db_session: AsyncSession, resource: str
) -> None:
    link = LINKS[resource]
    leaving = await _add_user(db_session, "leaving")
    staying = await _add_user(db_session, "staying")
    entries = [
        _entry(link, "srd"),
        _entry(link, "theirs", leaving),
        _entry(link, "kept", staying),
    ]
    book = Book(name="Everything", owner_id=staying.id)
    db_session.add_all([*entries, book])
    await db_session.flush()
    db_session.add_all(
        link.model(book_id=book.id, **{link.key.key: entry.id})
        for entry in entries
    )
    await db_session.flush()

    await db_session.delete(leaving)
    await db_session.flush()

    left = await db_session.scalars(select(link.content.name))
    assert set(left) == {"srd", "kept"}
    # and out of every book, whoever owns it
    linked = await db_session.scalars(
        select(link.content.name).join(link.model, link.key == link.content.id)
    )
    assert set(linked) == {"srd", "kept"}


# ── the read rule ────────────────────────────────────────────────────────────

# each entry -> who may read it besides its author, who may read them all
READERS: dict[str, set[str]] = {
    "srd": {"player", "stranger", "anonymous"},
    "homebrew in no book": set(),
    "homebrew in a private book": set(),
    "homebrew in a book the campaign shares": {"player"},
    "homebrew in a public book": {"player", "stranger", "anonymous"},
    # a book grants nothing unless the entry's own author owns it
    "homebrew in the stranger's public book": set(),
    "homebrew in the system book": set(),
}


@pytest.mark.parametrize("resource", LINKS)
async def test_who_may_read_each_entry(
    db_session: AsyncSession, resource: str
) -> None:
    link = LINKS[resource]
    author = await _add_user(db_session, "author")
    player = await _add_user(db_session, "player")
    stranger = await _add_user(db_session, "stranger")
    entries = {
        name: _entry(link, name, None if name == "srd" else author)
        for name in READERS
    }
    books = {
        "homebrew in a private book": Book(name="b", owner_id=author.id),
        "homebrew in a book the campaign shares": Book(
            name="b", owner_id=author.id
        ),
        "homebrew in a public book": Book(
            name="b", owner_id=author.id, is_public=True
        ),
        "homebrew in the stranger's public book": Book(
            name="b", owner_id=stranger.id, is_public=True
        ),
        "homebrew in the system book": Book(
            name="b", owner_id=None, is_public=True, is_system=True
        ),
    }
    campaign = Campaign(name="Weekly Game", owner_id=author.id)
    db_session.add_all([*entries.values(), *books.values(), campaign])
    await db_session.flush()
    db_session.add_all(
        [
            *(
                link.model(book_id=book.id, **{link.key.key: entries[name].id})
                for name, book in books.items()
            ),
            CampaignMember(campaign_id=campaign.id, user_id=player.id),
            CampaignBook(
                campaign_id=campaign.id,
                book_id=books["homebrew in a book the campaign shares"].id,
            ),
        ]
    )
    await db_session.flush()

    async def readable(user: User | None) -> set[str]:
        rows = await db_session.scalars(
            select(link.content.name).where(
                readable_content_predicate(user, link)
            )
        )
        return set(rows)

    def expected(reader: str) -> set[str]:
        return {name for name, readers in READERS.items() if reader in readers}

    assert await readable(author) == set(READERS)
    assert await readable(player) == expected("player")
    assert await readable(stranger) == expected("stranger")
    assert await readable(None) == expected("anonymous")


# ── the book routes ──────────────────────────────────────────────────────────


@dataclass(frozen=True)
class Game:
    """A DM sharing one homebrew entry with the player in their campaign.

    Attributes:
        resource: ``"monsters"``, ``"spells"``, or ``"items"``.
        entry: The entry's id.
        dm: A client signed in as the DM, who owns the entry.
        player: A client signed in as the player.
        campaign: The path of the DM's campaign, which the player is in.
        dms_book: The path of the DM's book, which holds the entry and which
            the campaign shares.
        players_book: The path of a book of the player's own, still empty.
    """

    resource: str
    entry: uuid.UUID
    dm: AsyncClient
    player: AsyncClient
    campaign: str
    dms_book: str
    players_book: str

    def link(self, book: str) -> str:
        """Return the path of the entry's link in a book."""
        return f"{book}/{self.resource}/{self.entry}"


def _client() -> AsyncClient:
    """Build a client with a cookie jar of its own, for one user."""
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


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


async def _create(client: AsyncClient, collection: str) -> str:
    """Create a book or a campaign, and return its path."""
    resp = await client.post(
        collection, json={"name": "Created"}, headers=_csrf(client)
    )
    assert resp.status_code == status.HTTP_201_CREATED
    return resp.headers["Location"]


async def _share(client: AsyncClient, campaign: str, book: str) -> None:
    """Enable a book on a campaign, both the client's own."""
    book_id = book.rpartition("/")[2]
    resp = await client.put(
        f"{campaign}/books/{book_id}", headers=_csrf(client)
    )
    assert resp.status_code == status.HTTP_201_CREATED


async def _join(db: AsyncSession, campaign: str, username: str) -> None:
    """Seed a membership directly; the invite flow has its own tests."""
    user_id = await db.scalar(select(User.id).where(User.username == username))
    campaign_id = uuid.UUID(campaign.rpartition("/")[2])
    db.add(CampaignMember(campaign_id=campaign_id, user_id=user_id))
    await db.flush()


async def _put(client: AsyncClient, link: str) -> int:
    return (await client.put(link, headers=_csrf(client))).status_code


async def _delete(client: AsyncClient, path: str) -> None:
    resp = await client.delete(path, headers=_csrf(client))
    assert resp.status_code == status.HTTP_204_NO_CONTENT


async def _seen(client: AsyncClient, book: str, resource: str) -> set[str]:
    """Return the ids a reader sees in a book, by every route that shows them.

    The list, the list's count, and the count on the book itself have to
    agree, or a count would give away an entry the list leaves out.
    """
    page = (await client.get(f"{book}/{resource}")).json()
    detail = (await client.get(book)).json()
    ids = {row["id"] for row in page["data"]}
    assert page["metadata"]["resultset"]["count"] == len(ids)
    assert detail[COUNTS[resource]] == len(ids)
    return ids


@pytest.fixture(params=LINKS)
async def game(
    request: pytest.FixtureRequest,
    db_session: AsyncSession,
    db_client: AsyncClient,
) -> AsyncGenerator[Game, None]:
    """Set the game up, once for each kind of content."""
    link = LINKS[request.param]
    async with _client() as player:
        await _signup(db_client, "gamemaster")
        await _signup(player, "player")
        dm = await db_session.scalar(
            select(User).where(User.username == "gamemaster")
        )
        entry = _entry(link, "homebrew", dm)
        db_session.add(entry)
        await db_session.flush()

        ready = Game(
            resource=request.param,
            entry=entry.id,
            dm=db_client,
            player=player,
            campaign=await _create(db_client, "/v1/campaigns"),
            dms_book=await _create(db_client, "/v1/books"),
            players_book=await _create(player, "/v1/books"),
        )
        added = await _put(ready.dm, ready.link(ready.dms_book))
        assert added == status.HTTP_204_NO_CONTENT
        await _share(ready.dm, ready.campaign, ready.dms_book)
        await _join(db_session, ready.campaign, "player")
        yield ready


async def test_owner_and_player_see_the_shared_entry(game: Game) -> None:
    for client in (game.dm, game.player):
        seen = await _seen(client, game.dms_book, game.resource)
        assert seen == {str(game.entry)}
        found = await client.get(game.link(game.dms_book))
        assert found.status_code == status.HTTP_204_NO_CONTENT


async def test_stranger_cannot_add_the_entry_to_a_book(game: Game) -> None:
    async with _client() as stranger:
        await _signup(stranger, "stranger")
        book = await _create(stranger, "/v1/books")
        refused = await stranger.put(game.link(book), headers=_csrf(stranger))
        nothing = str(uuid.uuid4())
        missing = await stranger.put(
            f"{book}/{game.resource}/{nothing}", headers=_csrf(stranger)
        )
        assert refused.status_code == status.HTTP_404_NOT_FOUND
        # nothing tells it apart from an entry that does not exist
        assert missing.status_code == refused.status_code
        assert missing.text.replace(nothing, "") == refused.text.replace(
            str(game.entry), ""
        )
        assert await _seen(stranger, book, game.resource) == set()


async def test_player_keeps_a_shared_entry_in_their_own_book(
    game: Game,
) -> None:
    link = game.link(game.players_book)
    assert await _put(game.player, link) == status.HTTP_204_NO_CONTENT
    seen = await _seen(game.player, game.players_book, game.resource)
    assert seen == {str(game.entry)}
    found = await game.player.get(link)
    assert found.status_code == status.HTTP_204_NO_CONTENT


async def _player_leaves(game: Game) -> None:
    await _delete(game.player, f"{game.campaign}/members/player")


async def _dm_removes_the_player(game: Game) -> None:
    await _delete(game.dm, f"{game.campaign}/members/player")


async def _dm_takes_the_entry_out(game: Game) -> None:
    await _delete(game.dm, game.link(game.dms_book))


async def _dm_stops_sharing_the_book(game: Game) -> None:
    book_id = game.dms_book.rpartition("/")[2]
    await _delete(game.dm, f"{game.campaign}/books/{book_id}")


async def _dm_deletes_the_book(game: Game) -> None:
    await _delete(game.dm, game.dms_book)


async def _dm_deletes_the_campaign(game: Game) -> None:
    await _delete(game.dm, game.campaign)


@pytest.mark.parametrize(
    "end_sharing",
    [
        _player_leaves,
        _dm_removes_the_player,
        _dm_takes_the_entry_out,
        _dm_stops_sharing_the_book,
        _dm_deletes_the_book,
        _dm_deletes_the_campaign,
    ],
)
async def test_entry_leaves_the_players_book_when_sharing_ends(
    game: Game,
    db_session: AsyncSession,
    end_sharing: Callable[[Game], Awaitable[None]],
) -> None:
    link = game.link(game.players_book)
    await _put(game.player, link)
    await end_sharing(game)

    seen = await _seen(game.player, game.players_book, game.resource)
    assert seen == set()
    hidden = await game.player.get(link)
    assert hidden.status_code == status.HTTP_404_NOT_FOUND
    assert await _put(game.player, link) == status.HTTP_404_NOT_FOUND

    # the book still holds the reference, and its owner can always remove it
    book_link = LINKS[game.resource]
    references = (
        select(func.count())
        .select_from(book_link.model)
        .where(
            book_link.key == game.entry,
            book_link.model.book_id
            == uuid.UUID(game.players_book.rpartition("/")[2]),
        )
    )
    assert await db_session.scalar(references) == 1
    await _delete(game.player, link)
    assert await db_session.scalar(references) == 0


async def test_entry_returns_when_it_is_shared_again(game: Game) -> None:
    await _put(game.player, game.link(game.players_book))
    await _dm_stops_sharing_the_book(game)
    await _share(game.dm, game.campaign, game.dms_book)
    seen = await _seen(game.player, game.players_book, game.resource)
    assert seen == {str(game.entry)}


async def test_a_players_book_does_not_pass_the_entry_on(
    game: Game, db_session: AsyncSession
) -> None:
    # the player runs a game too, and shares the book the DM's entry is in
    srd = _entry(LINKS[game.resource], "srd")
    db_session.add(srd)
    await db_session.flush()
    await _put(game.player, game.link(game.players_book))
    await _put(game.player, f"{game.players_book}/{game.resource}/{srd.id}")
    campaign = await _create(game.player, "/v1/campaigns")
    await _share(game.player, campaign, game.players_book)

    async with _client() as friend:
        await _signup(friend, "friend")
        await _join(db_session, campaign, "friend")
        seen = await _seen(friend, game.players_book, game.resource)
        assert seen == {str(srd.id)}
        hidden = await friend.get(game.link(game.players_book))
        assert hidden.status_code == status.HTTP_404_NOT_FOUND
        friends_book = await _create(friend, "/v1/books")
        refused = await _put(friend, game.link(friends_book))
        assert refused == status.HTTP_404_NOT_FOUND

    seen = await _seen(game.player, game.players_book, game.resource)
    assert seen == {str(srd.id), str(game.entry)}


async def test_nobody_reaches_the_entry_by_its_namespace(
    game: Game, db_session: AsyncSession
) -> None:
    # not even its owner: homebrew is read by id, never through the SRD's
    # detail routes, which check no one's access
    owner_id = await db_session.scalar(
        select(User.id).where(User.username == "gamemaster")
    )
    async with _client() as anonymous:
        for client in (game.dm, game.player, anonymous):
            resp = await client.get(
                f"/v1/{game.resource}/homebrew",
                params={"namespace": f"user:{owner_id}"},
            )
            assert resp.status_code == status.HTTP_404_NOT_FOUND


async def test_catalog_lists_leave_homebrew_out(game: Game) -> None:
    # they list one SRD edition, whoever asks and whichever book they pick
    catalog = f"/v1/{game.resource}"
    book_id = game.dms_book.rpartition("/")[2]
    for client in (game.dm, game.player):
        for params in ({}, {"book": book_id}):
            page = await client.get(catalog, params=params)
            assert page.json()["data"] == []
