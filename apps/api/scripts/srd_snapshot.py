"""Vendored SRD snapshot layout -- shared by the refresh and seed scripts.

The SRD catalog is vendored as JSON under ``apps/api/data/srd/<edition>/``,
one file per source resource. ``refresh_srd.py`` (network) writes it from
dnd5eapi.co; ``seed_srd.py`` (offline) reads it into the database. Keeping
the file format in one place means the two halves cannot drift.

Files hold the raw API detail payloads, sorted by ``index`` and serialized
with sorted keys so a refresh diff shows only real content changes. Volatile
bookkeeping fields (``updated_at``) are stripped on write for the same
reason. All content derivation (e.g. the magic-item attunement parse, or
converting 2024 payloads to the shared content shape) lives in the seed
script, not here.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from app.editions import ALL_EDITIONS

# One subdirectory per edition, named after its dnd5eapi.co path segment.
SNAPSHOT_ROOT = Path(__file__).resolve().parents[1] / "data" / "srd"

# Source resources, named after their dnd5eapi.co path segments. Equipment and
# magic items both land in the ``items`` table but are vendored separately.
RESOURCES: tuple[str, ...] = ("monsters", "spells", "equipment", "magic-items")

# Top-level fields that change on the source without a content change.
VOLATILE_FIELDS: frozenset[str] = frozenset({"updated_at"})


def snapshot_dir(edition: str, root: Path = SNAPSHOT_ROOT) -> Path:
    """Return the snapshot directory for an edition.

    Args:
        edition: An SRD edition (e.g. ``"2024"``).
        root: The snapshot root holding one directory per edition.

    Returns:
        The edition's snapshot directory.

    Raises:
        ValueError: If ``edition`` is not a known SRD edition.
    """
    if edition not in ALL_EDITIONS:
        msg = f"Unknown SRD edition: {edition!r}"
        raise ValueError(msg)
    return root / edition


def snapshot_path(resource: str, directory: Path) -> Path:
    """Return the snapshot file path for a source resource.

    Args:
        resource: A source resource name from ``RESOURCES``.
        directory: The edition snapshot directory.

    Returns:
        The path of the resource's JSON file.

    Raises:
        ValueError: If ``resource`` is not a known source resource.
    """
    if resource not in RESOURCES:
        msg = f"Unknown SRD resource: {resource!r}"
        raise ValueError(msg)
    return directory / f"{resource}.json"


def normalize_records(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Strip volatile fields and sort records by their SRD ``index``.

    Args:
        records: Raw API detail payloads.

    Returns:
        New record dicts without volatile fields, sorted by ``index``.
    """
    cleaned = [
        {k: v for k, v in record.items() if k not in VOLATILE_FIELDS}
        for record in records
    ]
    return sorted(cleaned, key=lambda record: str(record["index"]))


def serialize_records(records: list[dict[str, Any]]) -> str:
    """Serialize records in the stable, diff-friendly snapshot format.

    Args:
        records: Normalized records (see ``normalize_records``).

    Returns:
        Pretty-printed JSON with sorted keys and a trailing newline.
    """
    return (
        json.dumps(records, indent=2, sort_keys=True, ensure_ascii=False) + "\n"
    )


def write_snapshot(
    resource: str,
    records: list[dict[str, Any]],
    directory: Path,
) -> Path:
    """Normalize and atomically write a resource's snapshot file.

    Writes to a sibling temp file and renames it into place, so an interrupted
    refresh never leaves a truncated snapshot behind.

    Args:
        resource: A source resource name from ``RESOURCES``.
        records: Raw API detail payloads.
        directory: The edition snapshot directory.

    Returns:
        The path written.
    """
    path = snapshot_path(resource, directory)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(
        serialize_records(normalize_records(records)), encoding="utf-8"
    )
    os.replace(tmp, path)
    return path


def read_snapshot(resource: str, directory: Path) -> list[dict[str, Any]]:
    """Read a resource's vendored snapshot.

    Args:
        resource: A source resource name from ``RESOURCES``.
        directory: The edition snapshot directory.

    Returns:
        The vendored records.

    Raises:
        FileNotFoundError: If the snapshot has not been vendored yet.
        ValueError: If the file is not a JSON array of objects.
    """
    path = snapshot_path(resource, directory)
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, list) or not all(isinstance(r, dict) for r in data):
        msg = f"{path} is not a JSON array of objects"
        raise ValueError(msg)
    return data
