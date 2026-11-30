"""Tests for the SRD snapshot refresh, against a mocked HTTP transport."""

from __future__ import annotations

from typing import TYPE_CHECKING

import httpx
import pytest

from scripts.refresh_srd import fetch_resource, refresh
from scripts.srd_snapshot import read_snapshot

if TYPE_CHECKING:
    from pathlib import Path

_DETAILS = {
    "/api/2014/monsters/orc": {
        "index": "orc",
        "name": "Orc",
        "updated_at": "2026-01-01T00:00:00Z",
    },
    "/api/2014/monsters/goblin": {"index": "goblin", "name": "Goblin"},
}


def _handler(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    if path == "/api/2014/monsters":
        results = [
            {"index": d["index"], "name": d["name"], "url": url}
            for url, d in _DETAILS.items()
        ]
        return httpx.Response(200, json={"count": 2, "results": results})
    if path in _DETAILS:
        return httpx.Response(200, json=_DETAILS[path])
    return httpx.Response(404)


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        base_url="https://srd.test", transport=httpx.MockTransport(_handler)
    )


async def test_fetch_resource_reads_the_index_then_each_detail() -> None:
    async with _client() as client:
        records = await fetch_resource(client, "monsters", delay=0)
    assert [r["index"] for r in records] == ["orc", "goblin"]


async def test_fetch_resource_raises_on_an_error_status() -> None:
    async with _client() as client:
        with pytest.raises(httpx.HTTPStatusError):
            await fetch_resource(client, "spells", delay=0)


async def test_refresh_writes_a_normalized_snapshot(tmp_path: Path) -> None:
    await refresh(
        ["monsters"],
        directory=tmp_path,
        transport=httpx.MockTransport(_handler),
        delay=0,
    )
    assert read_snapshot("monsters", tmp_path) == [
        {"index": "goblin", "name": "Goblin"},
        {"index": "orc", "name": "Orc"},
    ]
