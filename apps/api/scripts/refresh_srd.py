"""Refresh the vendored SRD snapshot from dnd5eapi.co.

Usage (from apps/api/):
    uv run python -m scripts.refresh_srd                   # everything
    uv run python -m scripts.refresh_srd monsters          # some resources
    uv run python -m scripts.refresh_srd --edition 2024    # one edition

This is the only half of the SRD pipeline that touches the network. A
maintainer runs it occasionally, reviews the resulting diff under
``data/srd/`` like any other change, and commits it. Loading the snapshot
into a database is ``seed_srd.py``, which is offline.

Attribution
-----------
Content: Wizards of the Coast LLC -- SRD 5.1 and SRD 5.2 (CC BY 4.0)
Data:    5e-bits/5e-database -- https://github.com/5e-bits/5e-database
See scripts/SEED_ATTRIBUTION.md for full details.
"""

from __future__ import annotations

import argparse
import asyncio
from typing import TYPE_CHECKING, Any

import httpx

from app.editions import ALL_EDITIONS
from scripts.srd_snapshot import (
    RESOURCES,
    SNAPSHOT_ROOT,
    snapshot_dir,
    write_snapshot,
)

if TYPE_CHECKING:
    from collections.abc import Sequence
    from pathlib import Path

API_ORIGIN = "https://www.dnd5eapi.co"
REQUEST_DELAY = 0.1  # seconds between detail requests -- be polite
REQUEST_TIMEOUT = 30
TRANSPORT_RETRIES = 3


async def fetch_resource(
    client: httpx.AsyncClient,
    resource: str,
    *,
    edition: str,
    delay: float = REQUEST_DELAY,
) -> list[dict[str, Any]]:
    """Fetch every detail payload for one source resource.

    Reads the resource index, then each entry's detail sequentially with a
    small delay between requests to stay polite to the public API.

    Args:
        client: The HTTP client, rooted at the API origin.
        resource: A source resource name (e.g. ``"monsters"``).
        edition: The ruleset edition path segment (e.g. ``"2014"``).
        delay: Seconds to wait between detail requests.

    Returns:
        The raw detail payloads, in index order.

    Raises:
        httpx.HTTPStatusError: If any request returns an error status.
    """
    resp = await client.get(f"/api/{edition}/{resource}")
    resp.raise_for_status()
    index: list[dict[str, Any]] = resp.json()["results"]

    records: list[dict[str, Any]] = []
    total = len(index)
    for i, entry in enumerate(index, 1):
        detail = await client.get(entry["url"])
        detail.raise_for_status()
        records.append(detail.json())
        print(
            f"\r  {resource}: {i}/{total} -- {entry['name']}\033[K",
            end="",
            flush=True,
        )
        if i < total and delay:
            await asyncio.sleep(delay)
    print()
    return records


async def refresh(
    resources: Sequence[str],
    *,
    editions: Sequence[str] = ALL_EDITIONS,
    root: Path = SNAPSHOT_ROOT,
    transport: httpx.AsyncBaseTransport | None = None,
    delay: float = REQUEST_DELAY,
) -> None:
    """Fetch the given resources and rewrite their snapshot files.

    Args:
        resources: Source resource names to refresh.
        editions: The SRD editions to refresh.
        root: The snapshot root, holding one directory per edition.
        transport: The HTTP transport; defaults to one with connect retries.
        delay: Seconds to wait between detail requests.
    """
    async with httpx.AsyncClient(
        base_url=API_ORIGIN,
        timeout=REQUEST_TIMEOUT,
        transport=transport
        or httpx.AsyncHTTPTransport(retries=TRANSPORT_RETRIES),
    ) as client:
        for edition in editions:
            directory = snapshot_dir(edition, root)
            for resource in resources:
                print(f"-> Fetching {resource} ({edition})...")
                records = await fetch_resource(
                    client, resource, edition=edition, delay=delay
                )
                path = write_snapshot(resource, records, directory)
                print(f"   wrote {len(records)} records to {path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Refresh the vendored SRD snapshot from dnd5eapi.co."
    )
    parser.add_argument(
        "resources",
        nargs="*",
        choices=RESOURCES,
        help="Resources to refresh (default: all).",
    )
    parser.add_argument(
        "--edition",
        choices=ALL_EDITIONS,
        help="Refresh one edition only (default: every edition).",
    )
    args = parser.parse_args()
    asyncio.run(
        refresh(
            list(args.resources) or list(RESOURCES),
            editions=[args.edition] if args.edition else ALL_EDITIONS,
        )
    )
