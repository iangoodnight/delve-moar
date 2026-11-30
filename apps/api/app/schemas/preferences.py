"""Account preferences: the resource at ``/v1/account/preferences``."""

from pydantic import ConfigDict, Field

from app.editions import Edition
from app.schemas.base import AppSchema

MERGE_PATCH_MEDIA_TYPE = "application/merge-patch+json"

_PREFERRED_EDITION = (
    "The SRD edition to browse by default: '2014' or '2024'. Null means no "
    "choice was made, and clients then use 2014."
)


class AccountPreferences(AppSchema):
    """The account's preferences. Owner-only."""

    preferred_edition: Edition | None = Field(description=_PREFERRED_EDITION)


class AccountPreferencesPatch(AppSchema):
    """A JSON Merge Patch (RFC 7396) for the account's preferences.

    Members left out stay unchanged and a member set to null is cleared to
    its default. Unknown members are rejected rather than ignored, so a
    typo cannot silently do nothing.
    """

    model_config = ConfigDict(extra="forbid")

    preferred_edition: Edition | None = Field(
        default=None, description=_PREFERRED_EDITION
    )
