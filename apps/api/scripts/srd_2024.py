"""Convert 2024 SRD payloads to the content shape the API serves.

The 2024 data (SRD 5.2, from dnd5eapi.co ``/api/2024``) reshapes several
fields the content schemas and clients were built on: spell descriptions are
one string, equipment has a list of categories instead of one, magic-item
attunement is a flag, and monster armor class entries carry no type.
Converting at load time keeps a single content contract across editions.
Fields only the 2024 data has (bonus actions, weapon mastery, ...) pass
through unchanged.

Every function here is pure: one raw payload in, one new content dict out.
The vendored-snapshot tests run each against the whole 2024 snapshot.
"""

from __future__ import annotations

import re
from typing import Any

Record = dict[str, Any]

# Slugs dropped from a 2024 resource before loading. The magic "shield" is an
# umbrella entry for Shield +1/+2/+3 (each loaded on its own) and shares its
# slug with the mundane shield, while both land in the items table.
SKIPPED_SLUGS: dict[str, frozenset[str]] = {
    "magic-items": frozenset({"shield"}),
}

# equipment lists several categories; the first of these present names it
_EQUIPMENT_CATEGORIES = (
    "weapons",
    "armor",
    "ammunition",
    "tools",
    "adventuring-gear",
)

_ARMOR_CATEGORIES = {
    "light-armor": "Light",
    "medium-armor": "Medium",
    "heavy-armor": "Heavy",
    "shields": "Shield",
}

# The first desc line of a 2024 magic item restates its category, e.g.
# "Wondrous Item" or "Weapon (Glaive, Greatsword, or Longsword)".
_MAGIC_ITEM_CATEGORY_LINE_RE = re.compile(
    r"^(?:Wondrous Item|Potion|Ring|Rod|Staff|Wand|Scroll|Armor|Weapon"
    r"|Ammunition)\b(?:\s*\([^)]*\))?$"
)


def _paragraphs(text: str) -> list[str]:
    return [line.strip() for line in text.split("\n") if line.strip()]


def convert_monster(record: Record) -> Record:
    """Convert a 2024 monster payload.

    2024 armor class entries name no source. An entry that lists the armor
    worn gets type "armor" (as in the 2014 data); any other gets a blank
    type, which renders as the bare number the 2024 stat block prints.

    Args:
        record: The raw 2024 monster payload.

    Returns:
        The content dict.
    """
    content = dict(record)
    content["armor_class"] = [
        {
            **entry,
            "type": entry.get("type")
            or ("armor" if entry.get("armor") else ""),
        }
        for entry in record["armor_class"]
    ]
    return content


def convert_spell(record: Record) -> Record:
    """Convert a 2024 spell payload.

    The single ``description`` string becomes the ``desc`` paragraph list,
    and a string ``higher_level`` becomes a list, matching the 2014 shape.

    Args:
        record: The raw 2024 spell payload.

    Returns:
        The content dict.
    """
    content = {k: v for k, v in record.items() if k != "description"}
    content["desc"] = _paragraphs(record.get("description") or "")
    higher_level = record.get("higher_level")
    if isinstance(higher_level, str):
        content["higher_level"] = _paragraphs(higher_level)
    return content


def convert_equipment(record: Record) -> Record:
    """Convert a 2024 equipment payload.

    Derives the single ``equipment_category`` and the weapon and armor
    classification fields from the ``equipment_categories`` list, and
    renames ``description`` to ``desc``.

    Args:
        record: The raw 2024 equipment payload.

    Returns:
        The content dict.

    Raises:
        ValueError: If no known top-level category is listed.
    """
    categories = {c["index"]: c for c in record.get("equipment_categories", [])}
    top = next((c for c in _EQUIPMENT_CATEGORIES if c in categories), None)
    if top is None:
        msg = f"{record['index']}: no known equipment category"
        raise ValueError(msg)

    content = {k: v for k, v in record.items() if k != "description"}
    content["desc"] = list(record.get("description") or [])
    content["equipment_category"] = categories[top]
    if top == "weapons":
        if "martial-weapons" in categories:
            content["weapon_category"] = "Martial"
        elif "simple-weapons" in categories:
            content["weapon_category"] = "Simple"
        if "melee-weapons" in categories:
            content["weapon_range"] = "Melee"
        elif "ranged-weapons" in categories:
            content["weapon_range"] = "Ranged"
    if top == "armor":
        armor = next(
            (
                label
                for idx, label in _ARMOR_CATEGORIES.items()
                if idx in categories
            ),
            None,
        )
        if armor is not None:
            content["armor_category"] = armor
    return content


def convert_magic_item(record: Record) -> Record:
    """Convert a 2024 magic-item payload.

    Drops the leading category line from ``desc``, as the 2014 loader drops
    its preamble, and rebuilds ``requires_attunement`` from the
    ``attunement`` flag and ``limited-to`` ("requires attunement by a
    Paladin").

    Args:
        record: The raw 2024 magic-item payload.

    Returns:
        The content dict.
    """
    content = dict(record)
    desc: list[str] = list(record.get("desc") or [])
    if desc and _MAGIC_ITEM_CATEGORY_LINE_RE.match(desc[0].strip()):
        content["desc"] = desc[1:]
    if record.get("attunement"):
        limited_to = record.get("limited-to")
        content["requires_attunement"] = (
            f"requires attunement by a {limited_to}"
            if limited_to
            else "requires attunement"
        )
    return content
