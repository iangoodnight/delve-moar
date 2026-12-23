"""SRD seed -- loads the vendored SRD snapshot into the database, offline.

Usage (from apps/api/):
    uv run python -m scripts.seed_srd monsters
    uv run python -m scripts.seed_srd spells
    uv run python -m scripts.seed_srd items
    uv run python -m scripts.seed_srd all
    uv run python -m scripts.seed_srd all --edition 2024

Reads the JSON vendored under ``data/srd/<edition>/`` (written by
``refresh_srd.py``) and upserts it; no network access. Every edition loads
unless ``--edition`` picks one. Every run is idempotent: rows whose content
is unchanged are left alone (``updated_at`` included), so the deploy
pipeline can run this on every release.

All content derivation from the raw source payloads happens here, in pure
functions unit-tested against the vendored snapshot: each edition's
converters bring a payload to the shared content shape (lifting the 2014
magic-item attunement clause out of the description preamble; the 2024
reshaping in ``srd_2024.py``), then the row builders promote columns.

Attribution
-----------
Content: Wizards of the Coast LLC -- SRD 5.1 and SRD 5.2 (CC BY 4.0)
Data:    5e-bits/5e-database -- https://github.com/5e-bits/5e-database
See scripts/SEED_ATTRIBUTION.md for full details.
"""

from __future__ import annotations

import argparse
import asyncio
import re
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal
from typing import TYPE_CHECKING, Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import settings
from app.editions import ALL_EDITIONS, EDITIONS
from app.models import Item, Monster, Spell
from scripts import srd_2024
from scripts.srd_snapshot import SNAPSHOT_ROOT, read_snapshot, snapshot_dir

if TYPE_CHECKING:
    from collections.abc import Sequence
    from pathlib import Path

    from app.editions import Edition


def _content_source(attribution: str) -> dict[str, str]:
    return {
        "type": "srd",
        "license": "CC BY 4.0",
        "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": attribution,
        "data_provider": "5e-bits/5e-database",
        "data_provider_url": "https://github.com/5e-bits/5e-database",
    }


SRD_CONTENT_SOURCES: dict[Edition, dict[str, str]] = {
    "2014": _content_source(
        "Wizards of the Coast LLC — Systems Reference Document 5.1"
    ),
    "2024": _content_source(
        "Wizards of the Coast LLC — System Reference Document 5.2"
    ),
}

Row = dict[str, Any]
Convert = Callable[[dict[str, Any]], dict[str, Any]]
CatalogModel = type[Monster] | type[Spell] | type[Item]

# ---------------------------------------------------------------------------
# Magic-item metadata preamble parsing
# ---------------------------------------------------------------------------

# SRD magic items store a metadata line as the first `desc` entry, e.g.
# "Wondrous item, rare (requires attunement by a wizard)". It restates the
# item's category and rarity (both kept as structured columns) and is the
# only place the attunement requirement is recorded.
#
# Detect that preamble structurally: a short leading phrase, a comma, then a
# rarity classification. Anchoring the rarity right after a comma keeps prose
# mentions of "rare"/"legendary" mid-description from matching, and matching
# only up to the rarity tolerates the source category typo "Wondous item".
_MAGIC_ITEM_PREAMBLE_RE = re.compile(
    r"^.{0,140}?,\s*"
    r"(?:very\s+rare|rare|uncommon|common|legendary|artifact|varies|rarity\b)",
    re.IGNORECASE,
)

# The attunement clause within the preamble. Group 1 keeps any by-restriction
# ("requires attunement by a spellcaster").
_ATTUNEMENT_RE = re.compile(r"\((requires attunement[^)]*)\)", re.IGNORECASE)


def parse_magic_item_preamble(
    desc: list[str],
) -> tuple[str | None, list[str]]:
    """Split the SRD magic-item metadata preamble off the description.

    The first ``desc`` entry of an SRD magic item is a metadata line such as
    ``"Wondrous item, rare (requires attunement by a wizard)"``. It duplicates
    the item's category and rarity (both stored as structured columns) and
    carries the only record of the attunement requirement.

    When the first line is that preamble, return the parsed attunement clause
    (with any by-restriction preserved, or ``None`` when the item needs no
    attunement) and the description with the preamble line removed. When it is
    not, return the description unchanged with no attunement, so homebrew
    payloads and future data shapes pass through untouched.

    Args:
        desc: The item's ``desc`` list from the SRD payload.

    Returns:
        An ``(attunement, description)`` tuple.
    """
    if not desc:
        return None, desc
    first = desc[0].strip()
    if not _MAGIC_ITEM_PREAMBLE_RE.match(first):
        return None, desc
    match = _ATTUNEMENT_RE.search(first)
    attunement = match.group(1).strip() if match is not None else None
    return attunement, desc[1:]


def lift_magic_item_attunement(record: dict[str, Any]) -> dict[str, Any]:
    """Convert a 2014 magic-item payload to the shared content shape.

    Lifts the attunement clause out of the description preamble into
    ``requires_attunement`` and drops the redundant preamble line (see
    ``parse_magic_item_preamble``). The input is not mutated.

    Args:
        record: The raw 2014 magic-item payload.

    Returns:
        The content dict.
    """
    content = dict(record)
    raw_desc = record.get("desc")
    if raw_desc:
        attunement, description = parse_magic_item_preamble(raw_desc)
        content["desc"] = description
        if attunement is not None:
            content["requires_attunement"] = attunement
    return content


def _as_is(record: dict[str, Any]) -> dict[str, Any]:
    return record


# Per edition and source resource: raw payload -> shared content shape.
CONVERTERS: dict[Edition, dict[str, Convert]] = {
    "2014": {
        "monsters": _as_is,
        "spells": _as_is,
        "equipment": _as_is,
        "magic-items": lift_magic_item_attunement,
    },
    "2024": {
        "monsters": srd_2024.convert_monster,
        "spells": srd_2024.convert_spell,
        "equipment": srd_2024.convert_equipment,
        "magic-items": srd_2024.convert_magic_item,
    },
}

SKIPPED_SLUGS: dict[Edition, dict[str, frozenset[str]]] = {
    "2014": {},
    "2024": srd_2024.SKIPPED_SLUGS,
}


# ---------------------------------------------------------------------------
# Row builders -- pure: one converted content dict in, one table row out
# ---------------------------------------------------------------------------

# 2024 category indexes, keyed to the 2014 vocabulary that the items category
# filter (and its clients) already use.
_CATEGORY_ALIASES: dict[str, str] = {
    "potions": "potion",
    "rings": "ring",
    "staffs": "staff",
    "wands": "wand",
    "weapons": "weapon",
}

_RARITIES = frozenset(
    {"common", "uncommon", "rare", "very rare", "legendary", "artifact"}
)


def item_category(index: str) -> str:
    """Map an equipment-category index onto the 2014 category vocabulary.

    Args:
        index: An ``equipment_category`` index from either edition.

    Returns:
        The value stored in the ``item_category`` column.
    """
    return _CATEGORY_ALIASES.get(index, index)


def rarity(name: str) -> str:
    """Normalize a magic-item rarity name for the ``rarity`` column.

    Plain rarities lower-case ("Very Rare" -> "very rare"). A single rarity
    with a bonus note keeps the rarity ("Uncommon (+1)" -> "uncommon").
    Anything spanning several ("Rarity Varies", "Uncommon (+1), Rare (+2),
    or Very Rare (+3)") is "varies", as the 2014 data has it.

    Args:
        name: The source ``rarity.name``.

    Returns:
        The value stored in the ``rarity`` column.
    """
    base = re.sub(r"\s*\([^)]*\)", "", name).strip().lower()
    return base if base in _RARITIES else "varies"


def _base_row(content: dict[str, Any], edition: Edition) -> Row:
    return {
        "slug": content["index"],
        "source_namespace": EDITIONS[edition].namespace,
        "name": content["name"],
        "content": content,
        "content_source": SRD_CONTENT_SOURCES[edition],
    }


def monster_row(content: dict[str, Any], edition: Edition) -> Row:
    """Build a ``monsters`` row from monster content.

    Args:
        content: The converted monster content.
        edition: The SRD edition it belongs to.

    Returns:
        The row, with type and challenge rating promoted to columns.
    """
    cr_raw = content.get("challenge_rating", 0)
    return {
        **_base_row(content, edition),
        "monster_type": content.get("type"),
        "challenge_rating": Decimal(str(cr_raw)).quantize(Decimal("0.001")),
    }


def spell_row(content: dict[str, Any], edition: Edition) -> Row:
    """Build a ``spells`` row from spell content.

    Args:
        content: The converted spell content.
        edition: The SRD edition it belongs to.

    Returns:
        The row, with level and school promoted to columns.
    """
    return {
        **_base_row(content, edition),
        "level": content["level"],
        "school": content["school"]["index"],
    }


def equipment_row(content: dict[str, Any], edition: Edition) -> Row:
    """Build an ``items`` row from equipment content.

    Args:
        content: The converted equipment content.
        edition: The SRD edition it belongs to.

    Returns:
        The row. Equipment carries no rarity (that is a magic-item field).
    """
    return {
        **_base_row(content, edition),
        "item_category": item_category(content["equipment_category"]["index"]),
        "rarity": None,
    }


def magic_item_row(content: dict[str, Any], edition: Edition) -> Row:
    """Build an ``items`` row from magic-item content.

    Args:
        content: The converted magic-item content.
        edition: The SRD edition it belongs to.

    Returns:
        The row, with category and normalized rarity promoted to columns.
    """
    return {
        **_base_row(content, edition),
        "item_category": item_category(content["equipment_category"]["index"]),
        "rarity": rarity(content["rarity"]["name"]),
    }


# ---------------------------------------------------------------------------
# Upsert
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class LoadResult:
    """Row counts from loading one snapshot resource."""

    edition: Edition
    resource: str
    total: int
    inserted: int
    updated: int

    @property
    def unchanged(self) -> int:
        """Rows already present with identical content."""
        return self.total - self.inserted - self.updated


@dataclass(frozen=True)
class SnapshotSource:
    """How one vendored resource maps onto a catalog table."""

    resource: str
    model: CatalogModel
    build_row: Callable[[dict[str, Any], Edition], Row]
    columns: tuple[str, ...]


_ITEM_COLUMNS = ("name", "item_category", "rarity", "content", "content_source")

SOURCES: dict[str, SnapshotSource] = {
    "monsters": SnapshotSource(
        "monsters",
        Monster,
        monster_row,
        (
            "name",
            "monster_type",
            "challenge_rating",
            "content",
            "content_source",
        ),
    ),
    "spells": SnapshotSource(
        "spells",
        Spell,
        spell_row,
        ("name", "level", "school", "content", "content_source"),
    ),
    "equipment": SnapshotSource(
        "equipment", Item, equipment_row, _ITEM_COLUMNS
    ),
    "magic-items": SnapshotSource(
        "magic-items", Item, magic_item_row, _ITEM_COLUMNS
    ),
}

# CLI targets -> vendored resources. "items" spans both item sources.
TARGETS: dict[str, tuple[str, ...]] = {
    "monsters": ("monsters",),
    "spells": ("spells",),
    "items": ("equipment", "magic-items"),
}


def build_rows(
    edition: Edition, resource: str, records: Sequence[dict[str, Any]]
) -> list[Row]:
    """Convert raw snapshot records and build their table rows.

    Args:
        edition: The SRD edition the records belong to.
        resource: A vendored resource name (a ``SOURCES`` key).
        records: The raw snapshot records.

    Returns:
        One row per record, minus the edition's skipped slugs.
    """
    source = SOURCES[resource]
    convert = CONVERTERS[edition][resource]
    skipped = SKIPPED_SLUGS[edition].get(resource, frozenset())
    return [
        source.build_row(convert(record), edition)
        for record in records
        if record["index"] not in skipped
    ]


async def upsert_rows(
    session: AsyncSession,
    model: CatalogModel,
    rows: Sequence[Row],
    *,
    columns: Sequence[str],
) -> tuple[int, int]:
    """Insert new rows and update changed ones, leaving the rest untouched.

    Conflicts on the ``(slug, source_namespace)`` key update ``columns`` only
    when at least one of them differs, so an unchanged row keeps its
    ``updated_at``. ``xmax = 0`` in ``RETURNING`` is true for a freshly
    inserted row and false for an updated one; skipped rows return nothing.

    Args:
        session: The session to execute in. Not committed here.
        model: The catalog ORM model to write.
        rows: Row dicts from a row builder.
        columns: The mutable columns to compare and update.

    Returns:
        An ``(inserted, updated)`` count tuple.
    """
    if not rows:
        return 0, 0
    insert = pg_insert(model).values(list(rows))
    changed = sa.or_(
        *(
            getattr(model, col).is_distinct_from(insert.excluded[col])
            for col in columns
        )
    )
    upsert: sa.Executable = insert.on_conflict_do_update(
        index_elements=["slug", "source_namespace"],
        set_={
            **{col: insert.excluded[col] for col in columns},
            "updated_at": sa.func.now(),
        },
        where=changed,
    ).returning(sa.literal_column("xmax = 0").label("inserted"))
    flags = (await session.execute(upsert)).scalars().all()
    inserted = sum(1 for flag in flags if flag)
    return inserted, len(flags) - inserted


async def load_resource(
    session: AsyncSession,
    edition: Edition,
    resource: str,
    *,
    root: Path = SNAPSHOT_ROOT,
) -> LoadResult:
    """Load one vendored resource of one edition into its catalog table.

    Args:
        session: The session to execute in. Not committed here.
        edition: The SRD edition to load.
        resource: A vendored resource name (a ``SOURCES`` key).
        root: The snapshot root, holding one directory per edition.

    Returns:
        The load's row counts.
    """
    source = SOURCES[resource]
    records = read_snapshot(resource, snapshot_dir(edition, root))
    rows = build_rows(edition, resource, records)
    inserted, updated = await upsert_rows(
        session, source.model, rows, columns=source.columns
    )
    return LoadResult(edition, resource, len(rows), inserted, updated)


# ---------------------------------------------------------------------------
# Link content into the SRD book
# ---------------------------------------------------------------------------

_SRD_BOOK_JOINS = (
    ("book_monsters", "monsters", "monster_id"),
    ("book_spells", "spells", "spell_id"),
    ("book_items", "items", "item_id"),
)


async def link_srd_book(session: AsyncSession, edition: Edition) -> None:
    """Ensure an edition's system SRD book exists and holds its content.

    Idempotent: the book is created once (the 2014 one by migration 007 on
    most databases), then any of the edition's content not already in it is
    added. Run after loading so a fresh database -- where 007 created an
    empty book before content existed -- ends up with the catalog linked.

    Args:
        session: The session to execute in. Not committed here.
        edition: The SRD edition whose book to sync.
    """
    info = EDITIONS[edition]
    book_id = await session.scalar(
        sa.text("SELECT id FROM books WHERE slug = :slug").bindparams(
            slug=info.book_slug
        )
    )
    if book_id is None:
        book_id = await session.scalar(
            sa.text(
                "INSERT INTO books "
                "(name, slug, description, is_public, is_system) "
                "VALUES (:name, :slug, :description, true, true) "
                "RETURNING id"
            ).bindparams(
                name=info.book_name,
                slug=info.book_slug,
                description=(
                    f"The {info.document} catalog (CC BY 4.0). Read-only."
                ),
            )
        )
    # Table and column names come from the _SRD_BOOK_JOINS constant.
    for join_table, content_table, fk_col in _SRD_BOOK_JOINS:
        await session.execute(
            sa.text(
                f"INSERT INTO {join_table} (book_id, {fk_col}) "  # noqa: S608
                "SELECT :book_id, c.id "
                f"FROM {content_table} c "
                "WHERE c.source_namespace = :namespace "
                "ON CONFLICT DO NOTHING"
            ).bindparams(book_id=book_id, namespace=info.namespace)
        )


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------


async def seed(
    session: AsyncSession,
    targets: Sequence[str],
    *,
    editions: Sequence[Edition] = ALL_EDITIONS,
    root: Path = SNAPSHOT_ROOT,
) -> list[LoadResult]:
    """Load the targeted resources and keep each edition's book in sync.

    Args:
        session: The session to execute in. Not committed here, so the
            caller decides the transaction boundary.
        targets: CLI targets (``TARGETS`` keys).
        editions: The SRD editions to load.
        root: The snapshot root, holding one directory per edition.

    Returns:
        One ``LoadResult`` per edition and vendored resource loaded.
    """
    results: list[LoadResult] = []
    for edition in editions:
        results.extend(
            [
                await load_resource(session, edition, resource, root=root)
                for target in targets
                for resource in TARGETS[target]
            ]
        )
        await link_srd_book(session, edition)
    return results


def _print_attribution() -> None:
    print()
    print("  Attribution:")
    print("  - Content: Wizards of the Coast LLC -- SRD 5.1 and SRD 5.2")
    print("    (CC BY 4.0)")
    print("    https://creativecommons.org/licenses/by/4.0/")
    print("  - Data:    5e-bits/5e-database")
    print("    https://github.com/5e-bits/5e-database")
    print("  See scripts/SEED_ATTRIBUTION.md for full details.")
    print()


async def main(targets: Sequence[str], editions: Sequence[Edition]) -> None:
    """Seed the configured database from the vendored snapshot.

    Every target loads in one transaction, so a failed run leaves the
    catalog exactly as it was.

    Args:
        targets: CLI targets (``TARGETS`` keys).
        editions: The SRD editions to load.
    """
    engine = create_async_engine(settings.database_url)
    try:
        async with async_sessionmaker(
            engine, expire_on_commit=False
        )() as session:
            results = await seed(session, targets, editions=editions)
            await session.commit()
    finally:
        await engine.dispose()

    for r in results:
        print(
            f"-> {r.resource} ({r.edition}): {r.total} records "
            f"({r.inserted} inserted, {r.updated} updated, "
            f"{r.unchanged} unchanged)"
        )
    print("-> SRD books linked.")
    _print_attribution()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Load the vendored SRD snapshot into the database."
    )
    parser.add_argument(
        "targets",
        nargs="+",
        choices=[*TARGETS, "all"],
        help="Which data to seed. 'all' seeds everything.",
    )
    parser.add_argument(
        "--edition",
        choices=ALL_EDITIONS,
        help="Load one SRD edition only (default: every edition).",
    )
    args = parser.parse_args()
    selected = list(TARGETS) if "all" in args.targets else args.targets
    asyncio.run(
        main(selected, [args.edition] if args.edition else ALL_EDITIONS)
    )
