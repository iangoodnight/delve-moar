"""Tests for converting 2024 SRD payloads to the shared content shape."""

from __future__ import annotations

import copy
from typing import Any

import pytest

from scripts.srd_2024 import (
    convert_equipment,
    convert_magic_item,
    convert_monster,
    convert_spell,
)


def _categories(*indexes: str) -> list[dict[str, str]]:
    return [{"index": i, "name": i.title(), "url": f"/c/{i}"} for i in indexes]


def _equipment(*categories: str, **overrides: object) -> dict[str, Any]:
    return {
        "index": "longsword",
        "name": "Longsword",
        "equipment_categories": _categories(*categories),
        "description": [],
        **overrides,
    }


# ── Monsters ─────────────────────────────────────────────────────────────────


def test_monster_armor_class_gets_a_type() -> None:
    record = {
        "index": "goblin-warrior",
        "armor_class": [
            {"value": 15, "armor": [{"index": "leather-armor"}]},
            {"value": 12, "armor": []},
            {"value": 11, "type": "condition"},
        ],
    }
    content = convert_monster(record)
    assert [e["type"] for e in content["armor_class"]] == [
        "armor",
        "",
        "condition",
    ]
    assert "type" not in record["armor_class"][0]


def test_monster_passes_2024_only_fields_through() -> None:
    record = {
        "index": "goblin-warrior",
        "armor_class": [],
        "bonus_actions": [{"name": "Nimble Escape", "desc": "Disengage."}],
        "gear": "Leather Armor",
    }
    content = convert_monster(record)
    assert content["bonus_actions"] == record["bonus_actions"]
    assert content["gear"] == "Leather Armor"


# ── Spells ───────────────────────────────────────────────────────────────────


def test_spell_description_becomes_paragraphs() -> None:
    content = convert_spell(
        {
            "index": "fireball",
            "description": "A bright streak flashes.\n  Objects burn.\n\n",
            "higher_level": "The damage increases by 1d6.",
        }
    )
    assert content["desc"] == ["A bright streak flashes.", "Objects burn."]
    assert content["higher_level"] == ["The damage increases by 1d6."]
    assert "description" not in content


def test_spell_without_higher_level_keeps_it_absent() -> None:
    content = convert_spell({"index": "light", "description": "Glow."})
    assert content["desc"] == ["Glow."]
    assert "higher_level" not in content


# ── Equipment ────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("categories", "expected"),
    [
        (
            (
                "martial-melee-weapons",
                "martial-weapons",
                "melee-weapons",
                "weapons",
            ),
            {"weapon_category": "Martial", "weapon_range": "Melee"},
        ),
        (
            (
                "ranged-weapons",
                "simple-ranged-weapons",
                "simple-weapons",
                "weapons",
            ),
            {"weapon_category": "Simple", "weapon_range": "Ranged"},
        ),
        (("armor", "heavy-armor"), {"armor_category": "Heavy"}),
        (("armor", "shields"), {"armor_category": "Shield"}),
    ],
)
def test_equipment_derives_weapon_and_armor_classification(
    categories: tuple[str, ...], expected: dict[str, str]
) -> None:
    content = convert_equipment(_equipment(*categories))
    assert {k: content[k] for k in expected} == expected


@pytest.mark.parametrize(
    ("categories", "top"),
    [
        (("adventuring-gear", "equipment-packs"), "adventuring-gear"),
        (("artisans-tools", "tools"), "tools"),
        (("ammunition",), "ammunition"),
        # a quarterstaff doubles as an arcane focus but is filed as a weapon
        (
            ("arcane-foci", "druidic-foci", "simple-weapons", "weapons"),
            "weapons",
        ),
    ],
)
def test_equipment_picks_its_top_level_category(
    categories: tuple[str, ...], top: str
) -> None:
    content = convert_equipment(_equipment(*categories))
    assert content["equipment_category"]["index"] == top
    assert "weapon_category" in content or top != "weapons"


def test_equipment_renames_description_to_desc() -> None:
    content = convert_equipment(
        _equipment("adventuring-gear", description=["A wooden pole."])
    )
    assert content["desc"] == ["A wooden pole."]
    assert "description" not in content


def test_equipment_without_a_known_category_is_rejected() -> None:
    with pytest.raises(ValueError, match="no known equipment category"):
        convert_equipment(_equipment("vehicles"))


# ── Magic items ──────────────────────────────────────────────────────────────


def _magic_item(**overrides: object) -> dict[str, Any]:
    return {
        "index": "holy-avenger",
        "name": "Holy Avenger",
        "attunement": False,
        "desc": ["Weapon (Any Simple or Martial)", "You gain a +3 bonus."],
        **overrides,
    }


def test_magic_item_drops_the_category_line() -> None:
    record = _magic_item()
    original = copy.deepcopy(record)
    content = convert_magic_item(record)
    assert content["desc"] == ["You gain a +3 bonus."]
    assert record == original


def test_magic_item_keeps_a_first_line_that_is_prose() -> None:
    desc = ["You gain a +3 bonus.", "More text."]
    assert convert_magic_item(_magic_item(desc=desc))["desc"] == desc


@pytest.mark.parametrize(
    ("attunement", "limited_to", "expected"),
    [
        (False, None, None),
        (True, None, "requires attunement"),
        (True, "Paladin", "requires attunement by a Paladin"),
        (
            True,
            "Cleric, Druid, or Paladin",
            "requires attunement by a Cleric, Druid, or Paladin",
        ),
    ],
)
def test_magic_item_attunement_text(
    *, attunement: bool, limited_to: str | None, expected: str | None
) -> None:
    content = convert_magic_item(
        _magic_item(attunement=attunement, **{"limited-to": limited_to})
    )
    assert content.get("requires_attunement") == expected
