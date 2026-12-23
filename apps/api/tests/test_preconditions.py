"""If-Match and If-None-Match on writes (RFC 9110 13).

Books and campaigns share the rules, so most cases run against both;
preferences take them on PATCH.
"""

import json
import uuid

import pytest
from fastapi import status
from httpx import ASGITransport, AsyncClient, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.main import app
from app.merge_patch import MERGE_PATCH
from app.models import CampaignMember, User
from app.preconditions import Preconditions, if_match_holds

COLLECTIONS = ["/v1/books", "/v1/campaigns"]
STALE = '"00000000000000000000000000000000"'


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


async def _resource(client: AsyncClient, collection: str) -> tuple[str, str]:
    """Create a resource; return its path and the ETag a GET gives it."""
    created = await client.post(
        collection, json={"name": "Before"}, headers=_csrf(client)
    )
    assert created.status_code == status.HTTP_201_CREATED
    url = f"{collection}/{created.json()['id']}"
    read = await client.get(url)
    return url, read.headers["etag"]


async def _patch(
    client: AsyncClient, url: str, conditions: dict[str, str]
) -> Response:
    return await client.patch(
        url,
        content=json.dumps({"name": "After"}),
        headers={
            **_csrf(client),
            "Content-Type": MERGE_PATCH,
            **conditions,
        },
    )


async def _delete(
    client: AsyncClient, url: str, conditions: dict[str, str]
) -> Response:
    return await client.delete(url, headers={**_csrf(client), **conditions})


# ── unit ─────────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("field_value", "holds"),
    [
        ('"abc"', True),
        ('"other", "abc"', True),
        ("*", True),
        ('W/"abc"', False),
        ('"other"', False),
    ],
)
def test_if_match_uses_strong_comparison(
    field_value: str,
    holds: bool,  # noqa: FBT001
) -> None:
    assert if_match_holds(field_value, '"abc"') is holds


def test_no_fields_means_no_preconditions() -> None:
    assert not Preconditions()
    assert Preconditions(if_match="*")
    assert Preconditions(if_none_match="*")


# ── If-Match ─────────────────────────────────────────────────────────────────


@pytest.mark.parametrize("collection", COLLECTIONS)
async def test_stale_if_match_is_412_and_changes_nothing(
    db_client: AsyncClient, collection: str
) -> None:
    await _signup(db_client, "stale")
    url, tag = await _resource(db_client, collection)

    patched = await _patch(db_client, url, {"If-Match": STALE})
    assert patched.status_code == status.HTTP_412_PRECONDITION_FAILED
    assert patched.json()["errorCode"] == "PRECONDITION_FAILED"
    deleted = await _delete(db_client, url, {"If-Match": STALE})
    assert deleted.status_code == status.HTTP_412_PRECONDITION_FAILED

    read = await db_client.get(url)
    assert read.json()["name"] == "Before"
    assert read.headers["etag"] == tag


@pytest.mark.parametrize("collection", COLLECTIONS)
async def test_matching_if_match_updates_and_returns_the_new_tag(
    db_client: AsyncClient, collection: str
) -> None:
    await _signup(db_client, "matcher")
    url, tag = await _resource(db_client, collection)

    resp = await _patch(db_client, url, {"If-Match": tag})
    assert resp.status_code == status.HTTP_200_OK
    assert resp.json()["name"] == "After"
    assert resp.headers["content-location"] == url
    new_tag = resp.headers["etag"]
    assert new_tag != tag
    # the tag in the PATCH response is the one a GET now returns
    assert (await db_client.get(url)).headers["etag"] == new_tag
    # and the old one is now stale
    assert (
        await _patch(db_client, url, {"If-Match": tag})
    ).status_code == status.HTTP_412_PRECONDITION_FAILED


@pytest.mark.parametrize("collection", COLLECTIONS)
async def test_patch_without_preconditions_still_sends_validators(
    db_client: AsyncClient, collection: str
) -> None:
    await _signup(db_client, "plain")
    url, _ = await _resource(db_client, collection)
    resp = await _patch(db_client, url, {})
    assert resp.status_code == status.HTTP_200_OK
    assert resp.headers["etag"] == (await db_client.get(url)).headers["etag"]


@pytest.mark.parametrize("collection", COLLECTIONS)
async def test_if_match_star_and_lists(
    db_client: AsyncClient, collection: str
) -> None:
    await _signup(db_client, "lister")
    url, tag = await _resource(db_client, collection)
    assert (
        await _patch(db_client, url, {"If-Match": "*"})
    ).status_code == status.HTTP_200_OK
    tag = (await db_client.get(url)).headers["etag"]
    resp = await _patch(db_client, url, {"If-Match": f"{STALE}, {tag}"})
    assert resp.status_code == status.HTTP_200_OK


@pytest.mark.parametrize("collection", COLLECTIONS)
async def test_weak_if_match_never_matches(
    db_client: AsyncClient, collection: str
) -> None:
    await _signup(db_client, "weakling")
    url, tag = await _resource(db_client, collection)
    resp = await _patch(db_client, url, {"If-Match": f"W/{tag}"})
    assert resp.status_code == status.HTTP_412_PRECONDITION_FAILED


@pytest.mark.parametrize("collection", COLLECTIONS)
async def test_repeated_if_match_lines_are_one_list(
    db_client: AsyncClient, collection: str
) -> None:
    await _signup(db_client, "repeater")
    url, tag = await _resource(db_client, collection)
    resp = await db_client.patch(
        url,
        content=json.dumps({"name": "After"}),
        headers=[
            ("X-CSRF-Token", db_client.cookies[settings.csrf_cookie_name]),
            ("Content-Type", MERGE_PATCH),
            ("If-Match", STALE),
            ("If-Match", tag),
        ],
    )
    assert resp.status_code == status.HTTP_200_OK


@pytest.mark.parametrize("collection", COLLECTIONS)
async def test_delete_with_a_matching_if_match(
    db_client: AsyncClient, collection: str
) -> None:
    await _signup(db_client, "deleter")
    url, tag = await _resource(db_client, collection)
    assert (
        await _delete(db_client, url, {"If-Match": tag})
    ).status_code == status.HTTP_204_NO_CONTENT
    assert (await db_client.get(url)).status_code == status.HTTP_404_NOT_FOUND


# ── If-None-Match ────────────────────────────────────────────────────────────


@pytest.mark.parametrize("collection", COLLECTIONS)
async def test_if_none_match_on_writes(
    db_client: AsyncClient, collection: str
) -> None:
    await _signup(db_client, "noner")
    url, tag = await _resource(db_client, collection)
    # the resource exists, so * is false
    assert (
        await _patch(db_client, url, {"If-None-Match": "*"})
    ).status_code == status.HTTP_412_PRECONDITION_FAILED
    assert (
        await _delete(db_client, url, {"If-None-Match": "*"})
    ).status_code == status.HTTP_412_PRECONDITION_FAILED
    # weak comparison: the current tag, weak or not, is false
    for condition in (tag, f"W/{tag}"):
        resp = await _patch(db_client, url, {"If-None-Match": condition})
        assert resp.status_code == status.HTTP_412_PRECONDITION_FAILED, (
            condition
        )
    resp = await _patch(db_client, url, {"If-None-Match": STALE})
    assert resp.status_code == status.HTTP_200_OK


@pytest.mark.parametrize("collection", COLLECTIONS)
async def test_if_match_is_evaluated_before_if_none_match(
    db_client: AsyncClient, collection: str
) -> None:
    await _signup(db_client, "orderly")
    url, _ = await _resource(db_client, collection)
    # both are false; the 412 names the one 13.2.2 evaluates first
    resp = await _patch(
        db_client, url, {"If-Match": STALE, "If-None-Match": "*"}
    )
    assert resp.status_code == status.HTTP_412_PRECONDITION_FAILED
    assert resp.json()["developerMessage"].startswith("If-Match")


# ── preferences ──────────────────────────────────────────────────────────────

PREFERENCES = "/v1/account/preferences"


async def test_preferences_patch_is_conditional(db_client: AsyncClient) -> None:
    await _signup(db_client, "chooser")
    tag = (await db_client.get(PREFERENCES)).headers["etag"]

    async def patch(edition: str, condition: str) -> Response:
        return await db_client.patch(
            PREFERENCES,
            content=json.dumps({"preferredEdition": edition}),
            headers={
                **_csrf(db_client),
                "Content-Type": MERGE_PATCH,
                "If-Match": condition,
            },
        )

    assert (
        await patch("2024", STALE)
    ).status_code == status.HTTP_412_PRECONDITION_FAILED
    resp = await patch("2024", tag)
    assert resp.status_code == status.HTTP_200_OK
    assert (
        resp.headers["etag"]
        == (await db_client.get(PREFERENCES)).headers["etag"]
    )
    # the first tag is stale now, so the change cannot be undone blind
    assert (
        await patch("2014", tag)
    ).status_code == status.HTTP_412_PRECONDITION_FAILED
    assert (await db_client.get(PREFERENCES)).json() == {
        "preferredEdition": "2024"
    }


# ── the usual checks come first (13.2.1) ─────────────────────────────────────


@pytest.mark.parametrize("collection", COLLECTIONS)
async def test_hidden_resource_is_404_not_412(
    db_client: AsyncClient, collection: str
) -> None:
    await _signup(db_client, "hider")
    url, _ = await _resource(db_client, collection)
    # re-signup switches the persisted cookies to a different user
    await _signup(db_client, "seeker")
    assert (
        await _patch(db_client, url, {"If-Match": STALE})
    ).status_code == status.HTTP_404_NOT_FOUND
    assert (
        await _delete(db_client, url, {"If-Match": STALE})
    ).status_code == status.HTTP_404_NOT_FOUND


async def test_read_only_access_is_403_not_412(
    db_client: AsyncClient, db_session: AsyncSession
) -> None:
    await _signup(db_client, "gamemaster")
    url, _ = await _resource(db_client, "/v1/campaigns")
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as member:
        await _signup(member, "player")
        player = await db_session.scalar(
            select(User).where(User.username == "player")
        )
        assert player is not None
        db_session.add(
            CampaignMember(
                campaign_id=uuid.UUID(url.rsplit("/", 1)[1]),
                user_id=player.id,
            )
        )
        await db_session.flush()
        assert (
            await _patch(member, url, {"If-Match": STALE})
        ).status_code == status.HTTP_403_FORBIDDEN
        assert (
            await _delete(member, url, {"If-Match": STALE})
        ).status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.parametrize("collection", COLLECTIONS)
async def test_missing_csrf_is_403_not_412(
    db_client: AsyncClient, collection: str
) -> None:
    await _signup(db_client, "forger")
    url, _ = await _resource(db_client, collection)
    resp = await db_client.delete(url, headers={"If-Match": STALE})
    assert resp.status_code == status.HTTP_403_FORBIDDEN
    assert resp.json()["errorCode"] != "PRECONDITION_FAILED"


# ── schema ───────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("path", "methods"),
    [
        ("/v1/books/{book_id}", ("patch", "delete")),
        ("/v1/campaigns/{campaign_id}", ("patch", "delete")),
        (PREFERENCES, ("patch",)),
    ],
)
def test_conditional_writes_are_documented(
    path: str, methods: tuple[str, ...]
) -> None:
    operations = app.openapi()["paths"][path]
    for method in methods:
        operation = operations[method]
        assert "412" in operation["responses"], method
        headers = {
            p["name"] for p in operation["parameters"] if p["in"] == "header"
        }
        assert {"If-Match", "If-None-Match"} <= headers, method
    patched = operations["patch"]["responses"]["200"]["headers"]
    assert {"ETag", "Content-Location"} <= set(patched)
