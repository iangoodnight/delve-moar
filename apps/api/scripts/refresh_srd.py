"""Refresh the vendored SRD snapshot from dnd5eapi.co.

Usage (from apps/api/):
    uv run python -m scripts.refresh_srd            # every resource
    uv run python -m scripts.refresh_srd monsters   # one or more resources

This is the only half of the SRD pipeline that touches the network. A
maintainer runs it occasionally, reviews the resulting diff under
``data/srd/`` like any other change, and commits it. Loading the snapshot
into a database is ``seed_srd.py``, which is offline.

Attribution
-----------
Content: Wizards of the Coast LLC -- SRD 5.1 (CC BY 4.0)
Data:    5e-bits/5e-database -- https://github.com/5e-bits/5e-database
See scripts/SEED_ATTRIBUTION.md for full details.
"""

from __future__ import annotations

import argparse
import asyncio
from typing import TYPE_CHECKING, Any

import httpx

from scripts.srd_snapshot import (
    EDITION,
    RESOURCES,
    SNAPSHOT_DIR,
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
    edition: str = EDITION,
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
    directory: Path = SNAPSHOT_DIR,
    transport: httpx.AsyncBaseTransport | None = None,
    delay: float = REQUEST_DELAY,
) -> None:
    """Fetch the given resources and rewrite their snapshot files.

    Args:
        resources: Source resource names to refresh.
        directory: The edition snapshot directory to write.
        transport: The HTTP transport; defaults to one with connect retries.
        delay: Seconds to wait between detail requests.
    """
    async with httpx.AsyncClient(
        base_url=API_ORIGIN,
        timeout=REQUEST_TIMEOUT,
        transport=transport
        or httpx.AsyncHTTPTransport(retries=TRANSPORT_RETRIES),
    ) as client:
        for resource in resources:
            print(f"-> Fetching {resource} ({EDITION})...")
            records = await fetch_resource(client, resource, delay=delay)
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
    args = parser.parse_args()
    asyncio.run(refresh(list(args.resources) or list(RESOURCES)))
