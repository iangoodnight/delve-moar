"""SRD editions: the public ``edition`` axis and what it maps to internally.

Clients select and badge SRD content by ruleset edition ("2014" or "2024").
Internally each edition is a ``source_namespace`` on the catalog rows plus a
system book that collects them. The namespace is a storage detail; the API
speaks in editions (see docs/decisions/0016-srd-editions.md).
"""

from dataclasses import dataclass
from typing import Literal, get_args

Edition = Literal["2014", "2024"]


@dataclass(frozen=True)
class EditionInfo:
    """Everything keyed off one SRD edition."""

    edition: Edition
    # source_namespace on the catalog rows
    namespace: str
    # the system book holding the edition's catalog
    book_slug: str
    book_name: str
    # the licensed document, as its attribution names it
    document: str


EDITIONS: dict[Edition, EditionInfo] = {
    "2014": EditionInfo(
        edition="2014",
        namespace="srd-5.1",
        book_slug="srd-5.1",
        book_name="SRD 5.1",
        document="System Reference Document 5.1",
    ),
    "2024": EditionInfo(
        edition="2024",
        namespace="srd-5.2",
        book_slug="srd-5.2",
        book_name="SRD 5.2",
        document="System Reference Document 5.2",
    ),
}

ALL_EDITIONS: tuple[Edition, ...] = get_args(Edition)

# The namespaces that hold SRD content, which anyone may read.
SRD_NAMESPACES: tuple[str, ...] = tuple(
    info.namespace for info in EDITIONS.values()
)

# Requests that name no edition get this one, so pre-edition clients keep
# seeing exactly the catalog they always have.
DEFAULT_EDITION: Edition = "2014"

_EDITION_BY_NAMESPACE: dict[str, Edition] = {
    info.namespace: edition for edition, info in EDITIONS.items()
}


def edition_for_namespace(namespace: str) -> Edition | None:
    """Return the SRD edition stored under a namespace, if any.

    Args:
        namespace: A catalog row's ``source_namespace``.

    Returns:
        The edition, or ``None`` for non-SRD (homebrew) namespaces.
    """
    return _EDITION_BY_NAMESPACE.get(namespace)
