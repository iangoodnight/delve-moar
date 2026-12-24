"""SRD edition selection on the content endpoints (#463).

Each resource is seeded with a "shared" slug in both editions, plus one
slug only the 2024 catalog has and one homebrew entry, so the tests can
tell exactly which catalog a request reached. Parametrized across the
three content resources, which share the implementation.
"""

import uuid
from typing import Any

import pytest
from fastapi import status
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models import Item, Monster, Spell, User
from tests.conftest import (
    MINIMAL_MONSTER_CONTENT_FIXTURE,
    MINIMAL_SPELL_CONTENT_FIXTURE,
    SRD_CONTENT_SOURCE_FIXTURE,
)

RESOURCES = ["monsters", "spells", "items"]

_BREWER = uuid.uuid4()
_HOMEBREW = f"user:{_BREWER}"


def _row(resource: str, slug: str, namespace: str) -> Monster | Spell | Item:
    common: dict[str, Any] = {
        "slug": slug,
        "source_namespace": namespace,
        "owner_id": _BREWER if namespace == _HOMEBREW else None,
        "name": f"{slug} ({namespace})",
        "content_source": SRD_CONTENT_SOURCE_FIXTURE,
    }
    if resource == "monsters":
        return Monster(
            **common,
            monster_type="humanoid",
            challenge_rating=None,
            content={**MINIMAL_MONSTER_CONTENT_FIXTURE, "index": slug},
        )
    if resource == "spells":
        return Spell(
            **common,
            level=1,
            school="evocation",
            content={**MINIMAL_SPELL_CONTENT_FIXTURE, "index": slug},
        )
    return Item(
        **common,
        item_category="weapon",
        rarity=None,
        content={"name": slug, "index": slug},
    )


async def _seed(
    db_session: AsyncSession, resource: str
) -> dict[str, uuid.UUID]:
    rows = {
        "shared-2014": _row(resource, "shared", "srd-5.1"),
        "shared-2024": _row(resource, "shared", "srd-5.2"),
        "new-2024": _row(resource, "new-in-2024", "srd-5.2"),
        "homebrew": _row(resource, "brew", _HOMEBREW),
    }
    brewer = User(
        id=_BREWER,
        username="brewer",
        email="brewer@example.com",
        password_hash="x",
    )
    db_session.add(brewer)
    await db_session.flush()
    db_session.add_all(rows.values())
    await db_session.flush()
    return {key: row.id for key, row in rows.items()}


@pytest.mark.parametrize("resource", RESOURCES)
async def test_list_defaults_to_2014_and_badges_each_entry(
    db_session: AsyncSession, db_client: AsyncClient, resource: str
) -> None:
    await _seed(db_session, resource)
    resp = await db_client.get(f"/v1/{resource}")
    assert resp.status_code == status.HTTP_200_OK
    data = resp.json()["data"]
    assert [(r["slug"], r["edition"]) for r in data] == [("shared", "2014")]


@pytest.mark.parametrize("resource", RESOURCES)
async def test_list_selects_the_2024_catalog(
    db_session: AsyncSession, db_client: AsyncClient, resource: str
) -> None:
    await _seed(db_session, resource)
    resp = await db_client.get(f"/v1/{resource}", params={"edition": "2024"})
    assert resp.status_code == status.HTTP_200_OK
    data = resp.json()["data"]
    expected = {("shared", "2024"), ("new-in-2024", "2024")}
    assert {(r["slug"], r["edition"]) for r in data} == expected
    assert resp.json()["metadata"]["resultset"]["count"] == len(expected)


@pytest.mark.parametrize("resource", RESOURCES)
async def test_list_rejects_an_unknown_edition(
    db_client: AsyncClient, resource: str
) -> None:
    resp = await db_client.get(f"/v1/{resource}", params={"edition": "2030"})
    assert resp.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT


@pytest.mark.parametrize("resource", RESOURCES)
async def test_detail_resolves_the_requested_edition(
    db_session: AsyncSession, db_client: AsyncClient, resource: str
) -> None:
    ids = await _seed(db_session, resource)

    default = await db_client.get(f"/v1/{resource}/shared")
    assert default.status_code == status.HTTP_200_OK
    assert default.json()["id"] == str(ids["shared-2014"])
    assert default.json()["edition"] == "2014"

    newer = await db_client.get(
        f"/v1/{resource}/shared", params={"edition": "2024"}
    )
    assert newer.status_code == status.HTTP_200_OK
    assert newer.json()["id"] == str(ids["shared-2024"])
    assert newer.json()["edition"] == "2024"


@pytest.mark.parametrize("resource", RESOURCES)
async def test_detail_of_a_2024_only_slug_needs_the_edition(
    db_session: AsyncSession, db_client: AsyncClient, resource: str
) -> None:
    await _seed(db_session, resource)
    missing = await db_client.get(f"/v1/{resource}/new-in-2024")
    assert missing.status_code == status.HTTP_404_NOT_FOUND
    found = await db_client.get(
        f"/v1/{resource}/new-in-2024", params={"edition": "2024"}
    )
    assert found.status_code == status.HTTP_200_OK


@pytest.mark.parametrize("resource", RESOURCES)
async def test_detail_namespace_selects_an_srd_edition(
    db_session: AsyncSession, db_client: AsyncClient, resource: str
) -> None:
    ids = await _seed(db_session, resource)
    for namespace, key in (
        ("srd-5.1", "shared-2014"),
        ("srd-5.2", "shared-2024"),
    ):
        resp = await db_client.get(
            f"/v1/{resource}/shared", params={"namespace": namespace}
        )
        assert resp.status_code == status.HTTP_200_OK
        assert resp.json()["id"] == str(ids[key])


@pytest.mark.parametrize(
    "namespace",
    [_HOMEBREW, "user:", "srd-9.9", ""],
    ids=["homebrew", "no-user", "unknown", "empty"],
)
@pytest.mark.parametrize("resource", RESOURCES)
async def test_detail_finds_nothing_in_any_other_namespace(
    db_session: AsyncSession,
    db_client: AsyncClient,
    *,
    resource: str,
    namespace: str,
) -> None:
    # not even an entry that is there: homebrew gets no second way in
    await _seed(db_session, resource)
    for slug in ("brew", "shared"):
        resp = await db_client.get(
            f"/v1/{resource}/{slug}", params={"namespace": namespace}
        )
        assert resp.status_code == status.HTTP_404_NOT_FOUND
        assert resp.json()["errorCode"] == "RESOURCE_NOT_FOUND"


@pytest.mark.parametrize("resource", RESOURCES)
async def test_detail_rejects_edition_and_namespace_together(
    db_session: AsyncSession, db_client: AsyncClient, resource: str
) -> None:
    await _seed(db_session, resource)
    resp = await db_client.get(
        f"/v1/{resource}/shared",
        params={"edition": "2024", "namespace": "srd-5.1"},
    )
    assert resp.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    assert resp.json()["errorCode"] == "VALIDATION_ERROR"


@pytest.mark.parametrize("resource", RESOURCES)
async def test_a_book_mixing_editions_badges_each_entry(
    db_session: AsyncSession, db_client: AsyncClient, resource: str
) -> None:
    ids = await _seed(db_session, resource)
    signup = await db_client.post(
        "/v1/auth/signup",
        json={
            "username": f"mixer{resource[:1]}",
            "email": f"mixer{resource[:1]}@example.com",
            "password": "supersecret",
        },
    )
    assert signup.status_code == status.HTTP_201_CREATED
    csrf = {"X-CSRF-Token": db_client.cookies[settings.csrf_cookie_name]}
    book = await db_client.post(
        "/v1/books", json={"name": "Mixed"}, headers=csrf
    )
    book_id = book.json()["id"]
    for key in ("shared-2014", "shared-2024"):
        added = await db_client.put(
            f"/v1/books/{book_id}/{resource}/{ids[key]}", headers=csrf
        )
        assert added.status_code == status.HTTP_204_NO_CONTENT

    resp = await db_client.get(f"/v1/books/{book_id}/{resource}")
    assert resp.status_code == status.HTTP_200_OK
    assert sorted(r["edition"] for r in resp.json()["data"]) == ["2014", "2024"]
