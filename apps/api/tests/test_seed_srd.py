"""Tests for the offline SRD seed: preamble parse, row builders, and loading."""

from __future__ import annotations

from decimal import Decimal
from typing import TYPE_CHECKING, Any

import pytest
import sqlalchemy as sa

from app.constants import SRD_BOOK_SLUG, SRD_NAMESPACE
from scripts.seed_srd import (
    SRD_CONTENT_SOURCE,
    equipment_row,
    magic_item_row,
    monster_row,
    parse_magic_item_preamble,
    seed,
    spell_row,
)
from scripts.srd_snapshot import write_snapshot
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
            "Staff, very rare (requires attunement by a sorcerer, warlock, "
            "or wizard)",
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


def _monster(**overrides: Any) -> dict[str, Any]:
    return {**MINIMAL_MONSTER_CONTENT_FIXTURE, "index": "goblin", **overrides}


def _magic_item(**overrides: Any) -> dict[str, Any]:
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
    assert SRD_CONTENT_SOURCE == SRD_CONTENT_SOURCE_FIXTURE


def test_monster_row_promotes_type_and_challenge_rating() -> None:
    row = monster_row(_monster())
    assert row["slug"] == "goblin"
    assert row["source_namespace"] == SRD_NAMESPACE
    assert row["monster_type"] == "humanoid"
    assert row["challenge_rating"] == Decimal("0.250")
    assert row["content"]["name"] == "Goblin"


def test_monster_row_defaults_a_missing_challenge_rating_to_zero() -> None:
    record = _monster()
    del record["challenge_rating"]
    assert monster_row(record)["challenge_rating"] == Decimal("0.000")


def test_spell_row_promotes_level_and_school() -> None:
    row = spell_row(
        {
            "index": "fireball",
            "name": "Fireball",
            "level": 3,
            "school": {"index": "evocation", "name": "Evocation"},
        }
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
        }
    )
    assert row["item_category"] == "weapon"
    assert row["rarity"] is None


def test_magic_item_row_lifts_attunement_without_mutating_input() -> None:
    record = _magic_item()
    row = magic_item_row(record)
    assert row["rarity"] == "uncommon"
    assert row["content"]["requires_attunement"] == "requires attunement"
    assert row["content"]["desc"] == [
        "You gain a +1 bonus to AC and saving throws."
    ]
    assert len(record["desc"]) == 2
    assert "requires_attunement" not in record


def test_magic_item_row_without_attunement_or_desc() -> None:
    no_attune = magic_item_row(_magic_item(desc=["Wondrous item, common"]))
    assert "requires_attunement" not in no_attune["content"]
    no_desc = magic_item_row(_magic_item(desc=[]))
    assert no_desc["content"]["desc"] == []


# ── Loading against a real database ──────────────────────────────────────────


async def _count(session: AsyncSession, sql: str, **params: str) -> int:
    return int(await session.scalar(sa.text(sql).bindparams(**params)) or 0)


async def test_seed_is_idempotent_and_updates_only_changed_rows(
    db_session: AsyncSession, tmp_path: Path
) -> None:
    goblin = _monster()
    orc = _monster(index="orc", name="Orc", challenge_rating=0.5)
    write_snapshot("monsters", [goblin, orc], tmp_path)

    (first,) = await seed(db_session, ["monsters"], tmp_path)
    assert (first.inserted, first.updated, first.unchanged) == (2, 0, 0)

    (again,) = await seed(db_session, ["monsters"], tmp_path)
    assert (again.inserted, again.updated, again.unchanged) == (0, 0, 2)

    write_snapshot("monsters", [goblin, {**orc, "hit_points": 99}], tmp_path)
    (changed,) = await seed(db_session, ["monsters"], tmp_path)
    assert (changed.inserted, changed.updated, changed.unchanged) == (0, 1, 1)
    hit_points = await db_session.scalar(
        sa.text("SELECT content->>'hit_points' FROM monsters WHERE slug='orc'")
    )
    assert hit_points == "99"


async def test_seed_links_loaded_content_into_the_srd_book(
    db_session: AsyncSession, tmp_path: Path
) -> None:
    write_snapshot("equipment", [], tmp_path)
    write_snapshot("magic-items", [_magic_item()], tmp_path)

    results = await seed(db_session, ["items"], tmp_path)
    assert [r.resource for r in results] == ["equipment", "magic-items"]

    linked = await _count(
        db_session,
        "SELECT count(*) FROM book_items bi JOIN books b ON b.id = bi.book_id "
        "WHERE b.slug = :slug AND b.is_system",
        slug=SRD_BOOK_SLUG,
    )
    assert linked == 1

    await seed(db_session, ["items"], tmp_path)
    assert await _count(db_session, "SELECT count(*) FROM books") == 1
    assert await _count(db_session, "SELECT count(*) FROM book_items") == 1


async def test_vendored_snapshot_loads_cleanly(
    db_session: AsyncSession,
) -> None:
    results = await seed(db_session, ["monsters", "spells", "items"])
    assert all(r.total > 0 for r in results)
    assert all(r.inserted == r.total for r in results)
    totals = {r.resource: r.total for r in results}
    items = await _count(db_session, "SELECT count(*) FROM items")
    assert items == totals["equipment"] + totals["magic-items"]
