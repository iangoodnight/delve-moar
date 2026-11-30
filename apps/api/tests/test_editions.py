"""Tests for the SRD edition registry."""

from app.editions import (
    ALL_EDITIONS,
    DEFAULT_EDITION,
    EDITIONS,
    edition_for_namespace,
)


def test_every_edition_has_distinct_storage() -> None:
    assert set(EDITIONS) == set(ALL_EDITIONS)
    assert DEFAULT_EDITION == "2014"
    for field in ("namespace", "book_slug", "book_name", "document"):
        values = [getattr(info, field) for info in EDITIONS.values()]
        assert len(set(values)) == len(values)


def test_namespace_maps_back_to_its_edition() -> None:
    assert edition_for_namespace("srd-5.1") == "2014"
    assert edition_for_namespace("srd-5.2") == "2024"
    assert edition_for_namespace("user:123") is None
