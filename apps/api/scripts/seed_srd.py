"""SRD seed -- loads the vendored SRD snapshot into the database, offline.

Usage (from apps/api/):
    uv run python -m scripts.seed_srd monsters
    uv run python -m scripts.seed_srd spells
    uv run python -m scripts.seed_srd items
    uv run python -m scripts.seed_srd all

Reads the JSON vendored under ``data/srd/`` (written by ``refresh_srd.py``)
and upserts it; no network access. Every run is idempotent: rows whose
content is unchanged are left alone (``updated_at`` included), so the deploy
pipeline can run this on every release.

All content derivation from the raw source payloads (e.g. lifting the
magic-item attunement clause out of the description preamble) happens here,
in pure row builders that are unit-tested against the vendored snapshot.

Attribution
-----------
Content: Wizards of the Coast LLC -- SRD 5.1 (CC BY 4.0)
Data:    5e-bits/5e-database -- https://github.com/5e-bits/5e-database
See scripts/SEED_ATTRIBUTION.md for full details.
"""

from __future__ import annotations

import argparse
import asyncio
import re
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
from app.constants import SRD_BOOK_SLUG, SRD_NAMESPACE
from app.models import Item, Monster, Spell
from scripts.srd_snapshot import SNAPSHOT_DIR, read_snapshot

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence
    from pathlib import Path

SRD_CONTENT_SOURCE: dict[str, str] = {
    "type": "srd",
    "license": "CC BY 4.0",
    "license_url": "https://creativecommons.org/licenses/by/4.0/",
    "attribution": "Wizards of the Coast LLC — Systems Reference Document 5.1",
    "data_provider": "5e-bits/5e-database",
    "data_provider_url": "https://github.com/5e-bits/5e-database",
}

Row = dict[str, Any]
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


# ---------------------------------------------------------------------------
# Row builders -- pure: one raw source payload in, one table row out
# ---------------------------------------------------------------------------


def _base_row(record: dict[str, Any], content: dict[str, Any]) -> Row:
    return {
        "slug": record["index"],
        "source_namespace": SRD_NAMESPACE,
        "name": record["name"],
        "content": content,
        "content_source": SRD_CONTENT_SOURCE,
    }


def monster_row(record: dict[str, Any]) -> Row:
    """Build a ``monsters`` row from a raw SRD monster payload.

    Args:
        record: The raw monster payload.

    Returns:
        The row, with type and challenge rating promoted to columns.
    """
    cr_raw = record.get("challenge_rating", 0)
    return {
        **_base_row(record, record),
        "monster_type": record.get("type"),
        "challenge_rating": Decimal(str(cr_raw)).quantize(Decimal("0.001")),
    }


def spell_row(record: dict[str, Any]) -> Row:
    """Build a ``spells`` row from a raw SRD spell payload.

    Args:
        record: The raw spell payload.

    Returns:
        The row, with level and school promoted to columns.
    """
    return {
        **_base_row(record, record),
        "level": record["level"],
        "school": record["school"]["index"],
    }


def equipment_row(record: dict[str, Any]) -> Row:
    """Build an ``items`` row from a raw SRD equipment payload.

    Args:
        record: The raw equipment payload.

    Returns:
        The row. Equipment carries no rarity (that is a magic-item field).
    """
    return {
        **_base_row(record, record),
        "item_category": record["equipment_category"]["index"],
        "rarity": None,
    }


def magic_item_row(record: dict[str, Any]) -> Row:
    """Build an ``items`` row from a raw SRD magic-item payload.

    Lifts the attunement clause out of the description preamble into
    ``content.requires_attunement`` and drops the redundant preamble line
    (see ``parse_magic_item_preamble``). The input is not mutated.

    Args:
        record: The raw magic-item payload.

    Returns:
        The row, with category and lower-cased rarity promoted to columns.
    """
    content = dict(record)
    raw_desc = record.get("desc")
    if raw_desc:
        attunement, description = parse_magic_item_preamble(raw_desc)
        content["desc"] = description
        if attunement is not None:
            content["requires_attunement"] = attunement
    return {
        **_base_row(record, content),
        "item_category": record["equipment_category"]["index"],
        "rarity": record["rarity"]["name"].lower(),
    }


# ---------------------------------------------------------------------------
# Upsert
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class LoadResult:
    """Row counts from loading one snapshot resource."""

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
    build_row: Callable[[dict[str, Any]], Row]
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


async def upsert_rows(
    session: AsyncSession,
    model: CatalogModel,
    rows: Sequence[Row],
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
    resource: str,
    directory: Path = SNAPSHOT_DIR,
) -> LoadResult:
    """Load one vendored resource into its catalog table.

    Args:
        session: The session to execute in. Not committed here.
        resource: A vendored resource name (a ``SOURCES`` key).
        directory: The edition snapshot directory.

    Returns:
        The load's row counts.
    """
    source = SOURCES[resource]
    rows = [source.build_row(r) for r in read_snapshot(resource, directory)]
    inserted, updated = await upsert_rows(
        session, source.model, rows, source.columns
    )
    return LoadResult(resource, len(rows), inserted, updated)


# ---------------------------------------------------------------------------
# Link content into the SRD book
# ---------------------------------------------------------------------------

_SRD_BOOK_JOINS = (
    ("book_monsters", "monsters", "monster_id"),
    ("book_spells", "spells", "spell_id"),
    ("book_items", "items", "item_id"),
)


async def link_srd_book(session: AsyncSession) -> None:
    """Ensure the system SRD book exists and holds all SRD content.

    Idempotent: the book is created once (matching migration 007), then any
    SRD content not already in it is added. Run after loading so a fresh
    database -- where 007 created an empty book before content existed --
    ends up with the catalog linked.

    Args:
        session: The session to execute in. Not committed here.
    """
    book_id = await session.scalar(
        sa.text("SELECT id FROM books WHERE slug = :slug").bindparams(
            slug=SRD_BOOK_SLUG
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
                name="SRD 5.1",
                slug=SRD_BOOK_SLUG,
                description=(
                    "The System Reference Document 5.1 catalog "
                    "(CC BY 4.0). Read-only."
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
            ).bindparams(book_id=book_id, namespace=SRD_NAMESPACE)
        )


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------


async def seed(
    session: AsyncSession,
    targets: Sequence[str],
    directory: Path = SNAPSHOT_DIR,
) -> list[LoadResult]:
    """Load the targeted resources and keep the SRD book in sync.

    Args:
        session: The session to execute in. Not committed here, so the
            caller decides the transaction boundary.
        targets: CLI targets (``TARGETS`` keys).
        directory: The edition snapshot directory.

    Returns:
        One ``LoadResult`` per vendored resource loaded.
    """
    results = [
        await load_resource(session, resource, directory)
        for target in targets
        for resource in TARGETS[target]
    ]
    await link_srd_book(session)
    return results


def _print_attribution() -> None:
    print()
    print("  Attribution:")
    print("  - Content: Wizards of the Coast LLC -- SRD 5.1 (CC BY 4.0)")
    print("    https://creativecommons.org/licenses/by/4.0/")
    print("  - Data:    5e-bits/5e-database")
    print("    https://github.com/5e-bits/5e-database")
    print("  See scripts/SEED_ATTRIBUTION.md for full details.")
    print()


async def main(targets: Sequence[str]) -> None:
    """Seed the configured database from the vendored snapshot.

    Every target loads in one transaction, so a failed run leaves the
    catalog exactly as it was.

    Args:
        targets: CLI targets (``TARGETS`` keys).
    """
    engine = create_async_engine(settings.database_url)
    try:
        async with async_sessionmaker(
            engine, expire_on_commit=False
        )() as session:
            results = await seed(session, targets)
            await session.commit()
    finally:
        await engine.dispose()

    for r in results:
        print(
            f"-> {r.resource}: {r.total} records "
            f"({r.inserted} inserted, {r.updated} updated, "
            f"{r.unchanged} unchanged)"
        )
    print("-> SRD book linked.")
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
    args = parser.parse_args()
    selected = list(TARGETS) if "all" in args.targets else args.targets
    asyncio.run(main(selected))
