"""Tests for the vendored SRD snapshot: file format and the vendored data.

The integrity tests run offline against the committed ``data/srd/`` files,
so a refresh that would break the seed or the API's content schemas fails
in CI before it can reach a deploy.
"""

from __future__ import annotations

import itertools
import json
from typing import TYPE_CHECKING, Any

import pytest

from app.editions import ALL_EDITIONS
from app.schemas.item_content import SrdItemContent
from app.schemas.monster_content import SrdMonsterContent
from app.schemas.spell_content import SrdSpellContent
from scripts.seed_srd import SKIPPED_SLUGS, build_rows
from scripts.srd_snapshot import (
    RESOURCES,
    SNAPSHOT_ROOT,
    VOLATILE_FIELDS,
    normalize_records,
    read_snapshot,
    serialize_records,
    snapshot_dir,
    snapshot_path,
    write_snapshot,
)

if TYPE_CHECKING:
    from pathlib import Path

    from pydantic import BaseModel

    from app.editions import Edition

# ── File format ──────────────────────────────────────────────────────────────


def test_normalize_strips_volatile_fields_and_sorts_by_index() -> None:
    records: list[dict[str, Any]] = [
        {"index": "orc", "updated_at": "2026-01-01T00:00:00Z"},
        {"index": "goblin", "nested": {"updated_at": "kept"}},
    ]
    assert normalize_records(records) == [
        {"index": "goblin", "nested": {"updated_at": "kept"}},
        {"index": "orc"},
    ]


def test_serialize_is_stable_and_newline_terminated() -> None:
    text = serialize_records([{"name": "Gnoll", "index": "gnoll"}])
    assert text.endswith("]\n")
    assert text.index('"index"') < text.index('"name"')
    assert serialize_records(json.loads(text)) == text


def test_write_then_read_round_trips(tmp_path: Path) -> None:
    path = write_snapshot(
        "spells", [{"index": "b"}, {"index": "a", "updated_at": "x"}], tmp_path
    )
    assert path == tmp_path / "spells.json"
    assert not path.with_suffix(".json.tmp").exists()
    assert read_snapshot("spells", tmp_path) == [{"index": "a"}, {"index": "b"}]


def test_unknown_resource_is_rejected(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="Unknown SRD resource"):
        snapshot_path("vehicles", tmp_path)


def test_unknown_edition_is_rejected(tmp_path: Path) -> None:
    assert snapshot_dir("2024", tmp_path) == tmp_path / "2024"
    with pytest.raises(ValueError, match="Unknown SRD edition"):
        snapshot_dir("2030", tmp_path)


def test_read_rejects_a_non_array_file(tmp_path: Path) -> None:
    (tmp_path / "monsters.json").write_text('{"index": "x"}', encoding="utf-8")
    with pytest.raises(ValueError, match="not a JSON array"):
        read_snapshot("monsters", tmp_path)


# ── Vendored data integrity ──────────────────────────────────────────────────

_CONTENT_SCHEMAS: dict[str, type[BaseModel]] = {
    "monsters": SrdMonsterContent,
    "spells": SrdSpellContent,
    "equipment": SrdItemContent,
    "magic-items": SrdItemContent,
}


_VENDORED = list(itertools.product(ALL_EDITIONS, RESOURCES))


@pytest.fixture(scope="module")
def vendored() -> dict[tuple[Edition, str], list[dict[str, Any]]]:
    return {
        (edition, resource): read_snapshot(resource, snapshot_dir(edition))
        for edition, resource in _VENDORED
    }


@pytest.mark.parametrize(("edition", "resource"), _VENDORED)
def test_vendored_file_is_in_canonical_form(
    edition: str, resource: str
) -> None:
    # catches hand edits or a formatter run over data/srd/
    text = snapshot_path(resource, snapshot_dir(edition)).read_text(
        encoding="utf-8"
    )
    assert serialize_records(normalize_records(json.loads(text))) == text


@pytest.mark.parametrize(("edition", "resource"), _VENDORED)
def test_vendored_records_are_unique_and_clean(
    vendored: dict[tuple[Edition, str], list[dict[str, Any]]],
    edition: Edition,
    resource: str,
) -> None:
    records = vendored[edition, resource]
    assert records, f"{edition} {resource} snapshot is empty"
    indexes = [r["index"] for r in records]
    assert len(indexes) == len(set(indexes))
    assert not any(VOLATILE_FIELDS & r.keys() for r in records)


@pytest.mark.parametrize(("edition", "resource"), _VENDORED)
def test_vendored_records_build_rows_the_api_can_serve(
    vendored: dict[tuple[Edition, str], list[dict[str, Any]]],
    edition: Edition,
    resource: str,
) -> None:
    schema = _CONTENT_SCHEMAS[resource]
    for row in build_rows(edition, resource, vendored[edition, resource]):
        schema.model_validate(row["content"])


@pytest.mark.parametrize("edition", ALL_EDITIONS)
def test_item_sources_share_no_slugs(
    vendored: dict[tuple[Edition, str], list[dict[str, Any]]], edition: Edition
) -> None:
    # both land in the items table under one (slug, namespace) key
    equipment, magic = (
        {
            row["slug"]
            for row in build_rows(
                edition, resource, vendored[edition, resource]
            )
        }
        for resource in ("equipment", "magic-items")
    )
    assert not equipment & magic


@pytest.mark.parametrize("edition", ALL_EDITIONS)
def test_skipped_slugs_are_still_in_the_snapshot(
    vendored: dict[tuple[Edition, str], list[dict[str, Any]]], edition: Edition
) -> None:
    # a refresh that drops a skipped entry should drop it from the skip list
    for resource, slugs in SKIPPED_SLUGS[edition].items():
        present = {r["index"] for r in vendored[edition, resource]}
        assert slugs <= present


def test_every_2024_magic_item_sheds_its_category_line(
    vendored: dict[tuple[Edition, str], list[dict[str, Any]]],
) -> None:
    records = {r["index"]: r for r in vendored["2024", "magic-items"]}
    for row in build_rows("2024", "magic-items", list(records.values())):
        assert row["content"]["desc"] == records[row["slug"]]["desc"][1:]


def test_snapshot_lives_in_the_api_tree() -> None:
    assert SNAPSHOT_ROOT.parts[-2:] == ("data", "srd")
    assert {p.name for p in SNAPSHOT_ROOT.iterdir() if p.is_dir()} == set(
        ALL_EDITIONS
    )
