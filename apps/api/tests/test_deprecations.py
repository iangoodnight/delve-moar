"""Tests for the runtime deprecation signals (#524)."""

from datetime import UTC, datetime, timedelta, timezone
from typing import Any

import pytest
from fastapi import Response

from app import deprecations
from app.deprecations import (
    Deprecation,
    mark_deprecated,
    with_deprecation_headers,
)

DEPRECATED = datetime(2026, 12, 1, tzinfo=UTC)
SUNSET = datetime(2027, 3, 1, tzinfo=UTC)
LINK = "https://example.com/CHANGELOG.md#015---2026-12-01"

RUNNING = [
    value
    for value in vars(deprecations).values()
    if isinstance(value, Deprecation)
]


def _record(
    deprecated_at: datetime = DEPRECATED, sunset_at: datetime = SUNSET
) -> Deprecation:
    return Deprecation(
        issue=1, deprecated_at=deprecated_at, sunset_at=sunset_at, link=LINK
    )


def test_mark_deprecated_sets_the_three_headers() -> None:
    response = Response()
    mark_deprecated(response, _record())
    # RFC 9745 Structured Field Date: @ and Unix seconds
    assert response.headers["Deprecation"] == "@1796083200"
    # RFC 8594: an HTTP-date
    assert response.headers["Sunset"] == "Mon, 01 Mar 2027 00:00:00 GMT"
    assert response.headers["Link"] == (
        f'<{LINK}>; rel="deprecation"; type="text/html"'
    )


def test_mark_deprecated_keeps_other_link_values() -> None:
    response = Response(headers={"Link": '</v1/books?offset=20>; rel="next"'})
    mark_deprecated(response, _record())
    links = response.headers.getlist("Link")
    assert links[0] == '</v1/books?offset=20>; rel="next"'
    assert 'rel="deprecation"' in links[1]


def test_sunset_is_sent_in_gmt() -> None:
    eastern = timezone(timedelta(hours=-5))
    response = Response()
    mark_deprecated(
        response, _record(sunset_at=datetime(2027, 2, 28, 19, tzinfo=eastern))
    )
    assert response.headers["Sunset"] == "Mon, 01 Mar 2027 00:00:00 GMT"


def test_naive_dates_are_rejected() -> None:
    with pytest.raises(ValueError, match="timezone-aware"):
        _record(deprecated_at=DEPRECATED.replace(tzinfo=None))


def test_a_sunset_before_its_deprecation_is_rejected() -> None:
    with pytest.raises(ValueError, match="sunset"):
        _record(sunset_at=DEPRECATED - timedelta(days=1))


def test_the_running_deprecations() -> None:
    assert {record.issue for record in RUNNING} == {475, 478, 484, 485}


@pytest.mark.parametrize(
    "record", RUNNING, ids=lambda record: f"#{record.issue}"
)
def test_each_gives_at_least_the_notice_window(record: Deprecation) -> None:
    # docs/api-stability.md: at least 90 days, and at least one release
    assert record.sunset_at - record.deprecated_at >= timedelta(days=90)


def test_with_deprecation_headers_keeps_what_was_documented() -> None:
    responses: dict[int | str, dict[str, Any]] = {
        200: {
            "description": "Updated",
            "headers": {"ETag": {"schema": {"type": "string"}}},
        },
    }
    documented = with_deprecation_headers(responses, 200, "it is plain JSON")
    assert documented[200]["description"] == "Updated"
    assert set(documented[200]["headers"]) == {
        "ETag",
        "Deprecation",
        "Sunset",
        "Link",
    }
    # the input map is not changed
    assert set(responses[200]["headers"]) == {"ETag"}


def test_with_deprecation_headers_says_when_they_are_sent() -> None:
    documented = with_deprecation_headers({}, 204, "the PUT created the link")
    for header in documented[204]["headers"].values():
        assert header["description"].endswith(
            "Sent only when the PUT created the link."
        )
