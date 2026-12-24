"""Tests for the offline SRD seed: conversion, row builders, and loading."""

from __future__ import annotations

import copy
from decimal import Decimal
from typing import TYPE_CHECKING, Any

import pytest
import sqlalchemy as sa

from app.editions import EDITIONS
from app.models import Monster, User
from scripts.seed_srd import (
    SRD_CONTENT_SOURCES,
    build_rows,
    equipment_row,
    item_category,
    lift_magic_item_attunement,
    magic_item_row,
    monster_row,
    parse_magic_item_preamble,
    rarity,
    seed,
    spell_row,
)
from scripts.srd_snapshot import snapshot_dir, write_snapshot
from tests.conftest import (
    MINIMAL_MONSTER_CONTENT_FIXTURE,
    SRD_CONTENT_SOURCE_FIXTURE,
)

if TYPE_CHECKING:
    from pathlib import Path

    from sqlalchemy.ext.asyncio import AsyncSession

# ── Magic-item preamble parse ────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("first_line", "expected_attunement"),
    [
        (
            "Wondrous item, rare (requires attunement)",
            "requires attunement",
        ),
        (
            (
                "Staff, very rare (requires attunement by a sorcerer, warlock, "
                "or wizard)"
            ),
            "requires attunement by a sorcerer, warlock, or wizard",
        ),
        (
            "Ring, uncommon (requires attunement by a spellcaster)",
            "requires attunement by a spellcaster",
        ),
        ("Wondrous item, uncommon", None),
    ],
)
def test_parses_attunement_and_trims_preamble(
    first_line: str, expected_attunement: str | None
) -> None:
    attunement, description = parse_magic_item_preamble(
        [first_line, "Body text."]
    )
    assert attunement == expected_attunement
    assert description == ["Body text."]


def test_tolerates_source_category_typo() -> None:
    # The SRD data ships "Wondous item" (sic) for bracers-of-defense.
    attunement, description = parse_magic_item_preamble(
        ["Wondous item, rare (requires attunement)", "Body."]
    )
    assert attunement == "requires attunement"
    assert description == ["Body."]


@pytest.mark.parametrize(
    "first_line",
    [
        "Armor (shield), very rare (requires attunement)",
        "Weapon (any ammunition), uncommon (+1), rare (+2), or very rare (+3)",
        "Wondrous item, rarity by figurine",
    ],
)
def test_detects_richer_preamble_forms(first_line: str) -> None:
    _attunement, description = parse_magic_item_preamble([first_line, "Body."])
    assert description == ["Body."]


def test_item_level_attunement_only_reads_the_preamble() -> None:
    # Hammer of Thunderbolts has no item-level attunement; a property-level
    # "(Requires Attunement)" lives in a later line and must stay in prose.
    desc = [
        "Weapon (maul), legendary",
        "You gain a +1 bonus to attack and damage rolls with this weapon.",
        "Giant's Bane (Requires Attunement). You must be wearing a belt...",
    ]
    attunement, description = parse_magic_item_preamble(desc)
    assert attunement is None
    assert description[0].startswith("You gain")
    assert any("Requires Attunement" in line for line in description)


def test_passes_through_non_preamble_description() -> None:
    # Homebrew / non-SRD content: a real first sentence is left untouched.
    desc = ["A shimmering blade forged in dragonfire.", "More lore."]
    attunement, description = parse_magic_item_preamble(desc)
    assert attunement is None
    assert description == desc


def test_handles_empty_description() -> None:
    assert parse_magic_item_preamble([]) == (None, [])


# ── Row builders ─────────────────────────────────────────────────────────────


def _monster(**overrides: object) -> dict[str, Any]:
    return {**MINIMAL_MONSTER_CONTENT_FIXTURE, "index": "goblin", **overrides}


def _magic_item(**overrides: object) -> dict[str, Any]:
    return {
        "index": "cloak-of-protection",
        "name": "Cloak of Protection",
        "equipment_category": {"index": "wondrous-items", "name": "Wondrous"},
        "rarity": {"name": "Uncommon"},
        "desc": [
            "Wondrous item, uncommon (requires attunement)",
            "You gain a +1 bonus to AC and saving throws.",
        ],
        **overrides,
    }


def test_content_source_matches_the_shared_fixture() -> None:
    assert SRD_CONTENT_SOURCES["2014"] == SRD_CONTENT_SOURCE_FIXTURE


def test_each_edition_credits_its_own_document() -> None:
    assert SRD_CONTENT_SOURCES["2024"]["attribution"].endswith(
        "System Reference Document 5.2"
    )
    assert {
        k: v
        for k, v in SRD_CONTENT_SOURCES["2024"].items()
        if k != "attribution"
    } == {
        k: v
        for k, v in SRD_CONTENT_SOURCES["2014"].items()
        if k != "attribution"
    }


def test_monster_row_promotes_type_and_challenge_rating() -> None:
    row = monster_row(_monster(), "2014")
    assert row["slug"] == "goblin"
    assert row["source_namespace"] == "srd-5.1"
    assert row["monster_type"] == "humanoid"
    assert row["challenge_rating"] == Decimal("0.250")
    assert row["content"]["name"] == "Goblin"


def test_rows_carry_their_editions_namespace_and_attribution() -> None:
    row = monster_row(_monster(), "2024")
    assert row["source_namespace"] == "srd-5.2"
    assert row["content_source"] == SRD_CONTENT_SOURCES["2024"]


def test_monster_row_defaults_a_missing_challenge_rating_to_zero() -> None:
    record = _monster()
    del record["challenge_rating"]
    assert monster_row(record, "2014")["challenge_rating"] == Decimal("0.000")


def test_spell_row_promotes_level_and_school() -> None:
    row = spell_row(
        {
            "index": "fireball",
            "name": "Fireball",
            "level": 3,
            "school": {"index": "evocation", "name": "Evocation"},
        },
        "2014",
    )
    assert (row["slug"], row["level"], row["school"]) == (
        "fireball",
        3,
        "evocation",
    )


def test_equipment_row_has_no_rarity() -> None:
    row = equipment_row(
        {
            "index": "longsword",
            "name": "Longsword",
            "equipment_category": {"index": "weapon", "name": "Weapon"},
        },
        "2014",
    )
    assert row["item_category"] == "weapon"
    assert row["rarity"] is None


@pytest.mark.parametrize(
    ("index", "expected"),
    [
        ("weapon", "weapon"),
        ("weapons", "weapon"),
        ("potions", "potion"),
        ("staffs", "staff"),
        ("wondrous-items", "wondrous-items"),
        ("adventuring-gear", "adventuring-gear"),
    ],
)
def test_item_category_uses_the_2014_vocabulary(
    index: str, expected: str
) -> None:
    assert item_category(index) == expected


@pytest.mark.parametrize(
    ("name", "expected"),
    [
        ("Very Rare", "very rare"),
        ("Varies", "varies"),
        ("Rarity Varies", "varies"),
        ("Uncommon (+1)", "uncommon"),
        ("Uncommon (+1), Rare (+2), or Very Rare (+3)", "varies"),
        (
            "Rare (Silver or Brass), Very Rare (Bronze), or Legendary (Iron)",
            "varies",
        ),
    ],
)
def test_rarity_normalizes_both_editions(name: str, expected: str) -> None:
    assert rarity(name) == expected


def test_lifting_attunement_does_not_mutate_the_input() -> None:
    record = _magic_item()
    original = copy.deepcopy(record)
    content = lift_magic_item_attunement(record)
    assert content["requires_attunement"] == "requires attunement"
    assert content["desc"] == ["You gain a +1 bonus to AC and saving throws."]
    assert record == original
    assert "requires_attunement" not in record


def test_lifting_attunement_without_attunement_or_desc() -> None:
    no_attune = lift_magic_item_attunement(
        _magic_item(desc=["Wondrous item, common"])
    )
    assert "requires_attunement" not in no_attune
    assert lift_magic_item_attunement(_magic_item(desc=[]))["desc"] == []


def test_magic_item_row_promotes_category_and_rarity() -> None:
    row = magic_item_row(_magic_item(), "2014")
    assert (row["item_category"], row["rarity"]) == (
        "wondrous-items",
        "uncommon",
    )


def test_build_rows_converts_per_edition_and_skips_listed_slugs() -> None:
    shield = _magic_item(index="shield", name="Shield")
    rows_2014 = build_rows("2014", "magic-items", [_magic_item(), shield])
    assert [r["slug"] for r in rows_2014] == ["cloak-of-protection", "shield"]
    assert (
        rows_2014[0]["content"]["requires_attunement"] == "requires attunement"
    )

    cloak_2024 = _magic_item(
        desc=["Wondrous Item", "You gain a +1 bonus to AC."], attunement=True
    )
    (row,) = build_rows("2024", "magic-items", [cloak_2024, shield])
    assert row["source_namespace"] == "srd-5.2"
    assert row["content"]["desc"] == ["You gain a +1 bonus to AC."]
    assert row["content"]["requires_attunement"] == "requires attunement"


# ── Loading against a real database ──────────────────────────────────────────


async def _count(session: AsyncSession, sql: str, **params: str) -> int:
    return int(await session.scalar(sa.text(sql).bindparams(**params)) or 0)


async def test_seed_is_idempotent_and_updates_only_changed_rows(
    db_session: AsyncSession, tmp_path: Path
) -> None:
    goblin = _monster()
    orc = _monster(index="orc", name="Orc", challenge_rating=0.5)
    directory = snapshot_dir("2014", tmp_path)
    write_snapshot("monsters", [goblin, orc], directory)

    (first,) = await seed(
        db_session, ["monsters"], editions=["2014"], root=tmp_path
    )
    assert (first.inserted, first.updated, first.unchanged) == (2, 0, 0)

    (again,) = await seed(
        db_session, ["monsters"], editions=["2014"], root=tmp_path
    )
    assert (again.inserted, again.updated, again.unchanged) == (0, 0, 2)

    write_snapshot("monsters", [goblin, {**orc, "hit_points": 99}], directory)
    (changed,) = await seed(
        db_session, ["monsters"], editions=["2014"], root=tmp_path
    )
    assert (changed.inserted, changed.updated, changed.unchanged) == (0, 1, 1)
    hit_points = await db_session.scalar(
        sa.text("SELECT content->>'hit_points' FROM monsters WHERE slug='orc'")
    )
    assert hit_points == "99"


async def test_seed_leaves_homebrew_untouched(
    db_session: AsyncSession, tmp_path: Path
) -> None:
    # homebrew can share an SRD entry's slug, in a namespace of its own
    owner = User(username="brewer", email="b@example.com", password_hash="x")
    db_session.add(owner)
    await db_session.flush()
    homebrew = Monster(
        slug="goblin",
        source_namespace=f"user:{owner.id}",
        owner_id=owner.id,
        name="Goblin of My Own",
        content=_monster(name="Goblin of My Own"),
        content_source={},
    )
    db_session.add(homebrew)
    await db_session.flush()

    async def stored() -> dict[str, Any]:
        row = await db_session.execute(
            sa.select(Monster.__table__).where(Monster.id == homebrew.id)
        )
        return dict(row.mappings().one())

    before = await stored()
    directory = snapshot_dir("2014", tmp_path)
    for hit_points in (7, 99):  # a first load, then one with a change
        write_snapshot("monsters", [_monster(hit_points=hit_points)], directory)
        (load,) = await seed(
            db_session, ["monsters"], editions=["2014"], root=tmp_path
        )
        assert load.inserted + load.updated == 1
        assert await stored() == before

    # nor does it join the public SRD book, which holds the SRD goblin
    in_books = await db_session.scalars(
        sa.text(
            "SELECT m.source_namespace FROM book_monsters bm "
            "JOIN monsters m ON m.id = bm.monster_id"
        )
    )
    assert list(in_books) == ["srd-5.1"]


async def test_seed_links_each_editions_content_into_its_own_book(
    db_session: AsyncSession, tmp_path: Path
) -> None:
    cloak_2024 = _magic_item(
        desc=["Wondrous Item", "+1 to AC."], attunement=True
    )
    for edition, magic_items in (
        ("2014", [_magic_item()]),
        ("2024", [cloak_2024]),
    ):
        directory = snapshot_dir(edition, tmp_path)
        write_snapshot("equipment", [], directory)
        write_snapshot("magic-items", magic_items, directory)

    results = await seed(db_session, ["items"], root=tmp_path)
    assert [(r.edition, r.resource) for r in results] == [
        ("2014", "equipment"),
        ("2014", "magic-items"),
        ("2024", "equipment"),
        ("2024", "magic-items"),
    ]

    for info in EDITIONS.values():
        linked = await _count(
            db_session,
            "SELECT count(*) FROM book_items bi "
            "JOIN books b ON b.id = bi.book_id "
            "JOIN items i ON i.id = bi.item_id "
            "WHERE b.slug = :slug AND b.is_system AND b.name = :name "
            "AND i.source_namespace = :namespace",
            slug=info.book_slug,
            name=info.book_name,
            namespace=info.namespace,
        )
        assert linked == 1

    await seed(db_session, ["items"], root=tmp_path)
    assert await _count(db_session, "SELECT count(*) FROM books") == len(
        EDITIONS
    )
    assert await _count(db_session, "SELECT count(*) FROM book_items") == len(
        EDITIONS
    )


async def test_vendored_snapshot_loads_cleanly(
    db_session: AsyncSession,
) -> None:
    results = await seed(db_session, ["monsters", "spells", "items"])
    assert {r.edition for r in results} == {"2014", "2024"}
    assert all(r.total > 0 for r in results)
    assert all(r.inserted == r.total for r in results)
    items = await _count(db_session, "SELECT count(*) FROM items")
    assert items == sum(
        r.total for r in results if r.resource in ("equipment", "magic-items")
    )
