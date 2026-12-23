"""Runtime signals for deprecated API behavior (RFC 9745, RFC 8594).

The deprecation process (``docs/api-stability.md``) marks a deprecated part
of the contract in the OpenAPI schema and announces it in the changelog.
Those reach integrators who read them; these headers reach the ones who only
read responses. A response that exercises a deprecated behavior carries:

- ``Deprecation`` (RFC 9745): when the deprecation took effect, as a
  Structured Field Date, ``@`` followed by Unix seconds.
- ``Sunset`` (RFC 8594): the earliest the deprecated behavior may stop, as
  an HTTP-date. It is a floor: the switch ships in the first release after
  it, never before.
- ``Link`` with ``rel="deprecation"`` (RFC 9745): the changelog section that
  announced the deprecation and names the replacement. It is appended, so a
  response's other ``Link`` values stay.

A response that does not exercise one carries none of them, so a client can
alert on the header. Each running deprecation is one :class:`Deprecation`
record below; the change that ends it removes the record.
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from email.utils import format_datetime
from typing import Any

from fastapi import Response

CHANGELOG_URL = (
    "https://github.com/iangoodnight/delvemoar/blob/main/CHANGELOG.md"
)


@dataclass(frozen=True, kw_only=True)
class Deprecation:
    """A deprecated behavior still served through its notice window.

    Attributes:
        issue: The issue that tracks switching the behavior.
        deprecated_at: When the deprecation took effect: the release that
            announced it.
        sunset_at: The earliest the deprecated behavior may stop.
        link: Where the deprecation is documented for people.
    """

    issue: int
    deprecated_at: datetime
    sunset_at: datetime
    link: str

    def __post_init__(self) -> None:
        """Hold the dates to what the headers need.

        Raises:
            ValueError: If a date is naive, or the sunset comes before the
                deprecation took effect (RFC 9745 section 4).
        """
        if self.deprecated_at.tzinfo is None or self.sunset_at.tzinfo is None:
            msg = "Deprecation dates must be timezone-aware."
            raise ValueError(msg)
        if self.sunset_at < self.deprecated_at:
            msg = "A sunset cannot come before its deprecation."
            raise ValueError(msg)


def mark_deprecated(response: Response, deprecation: Deprecation) -> None:
    """Signal on a response that its request used a deprecated behavior.

    Sets ``Deprecation`` and ``Sunset``, and appends a ``Link`` with
    ``rel="deprecation"`` next to any ``Link`` the response already has.

    Args:
        response: The response to mark. A route's injected ``Response``
            works too: FastAPI copies its headers onto the one it sends.
        deprecation: The deprecated behavior the request used.
    """
    seconds = int(deprecation.deprecated_at.timestamp())
    response.headers["Deprecation"] = f"@{seconds}"
    response.headers["Sunset"] = format_datetime(
        deprecation.sunset_at.astimezone(UTC), usegmt=True
    )
    response.headers.append(
        "Link", f'<{deprecation.link}>; rel="deprecation"; type="text/html"'
    )


def deprecation_header_docs(when: str) -> dict[str, dict[str, Any]]:
    """Describe the deprecation headers for a route's OpenAPI responses.

    Args:
        when: When a response carries them, as a clause that completes
            "Sent only when ...".

    Returns:
        OpenAPI header objects for ``Deprecation``, ``Sunset``, and
        ``Link``, to merge into a response's ``headers``.
    """
    only = f"Sent only when {when}."
    return {
        "Deprecation": {
            "description": (
                "When the deprecation took effect, as `@` and Unix seconds "
                f"(RFC 9745). {only}"
            ),
            "schema": {"type": "string"},
        },
        "Sunset": {
            "description": (
                "The earliest date the deprecated behavior may stop, as an "
                f"HTTP-date (RFC 8594). {only}"
            ),
            "schema": {"type": "string"},
        },
        "Link": {
            "description": (
                'The changelog entry for the deprecation, `rel="deprecation"`'
                f" (RFC 9745). {only}"
            ),
            "schema": {"type": "string"},
        },
    }


def with_deprecation_headers(
    responses: dict[int | str, dict[str, Any]], status_code: int, when: str
) -> dict[int | str, dict[str, Any]]:
    """Document the deprecation headers on one of a route's responses.

    Args:
        responses: The route's OpenAPI ``responses`` map.
        status_code: The status whose response can carry the headers.
        when: When it carries them, as a clause that completes "Sent only
            when ...".

    Returns:
        A copy of ``responses`` whose ``status_code`` entry documents the
        deprecation headers next to any headers it already documented.
    """
    entry = dict(responses.get(status_code, {}))
    entry["headers"] = {
        **entry.get("headers", {}),
        **deprecation_header_docs(when),
    }
    return {**responses, status_code: entry}


# Everything running today was announced in v0.1.5, and the notice window
# is at least 90 days (docs/api-stability.md).
_V0_1_5 = datetime(2026, 12, 1, tzinfo=UTC)
_V0_1_5_SUNSET = datetime(2027, 3, 1, tzinfo=UTC)
_V0_1_5_NOTES = f"{CHANGELOG_URL}#015---2026-12-01"

# `application/json` content on PATCH /v1/books/{id}; send merge-patch.
BOOK_PATCH_JSON = Deprecation(
    issue=475,
    deprecated_at=_V0_1_5,
    sunset_at=_V0_1_5_SUNSET,
    link=_V0_1_5_NOTES,
)

# The `detail` field in framework 404 and 405 bodies.
FRAMEWORK_ERROR_DETAIL = Deprecation(
    issue=484,
    deprecated_at=_V0_1_5,
    sunset_at=_V0_1_5_SUNSET,
    link=_V0_1_5_NOTES,
)

# A book content-link PUT that creates the link answering 204, not 201.
LINK_PUT_CREATED_204 = Deprecation(
    issue=478,
    deprecated_at=_V0_1_5,
    sunset_at=_V0_1_5_SUNSET,
    link=_V0_1_5_NOTES,
)

# A resend-verification that queues an email answering 204, not 202.
RESEND_VERIFICATION_204 = Deprecation(
    issue=485,
    deprecated_at=_V0_1_5,
    sunset_at=_V0_1_5_SUNSET,
    link=_V0_1_5_NOTES,
)
