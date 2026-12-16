"""Request and response schemas for account self-service (#280)."""

import uuid
from datetime import datetime

from pydantic import EmailStr, Field

from app.schemas.auth import Author, Password, UserResponse
from app.schemas.base import AppSchema
from app.schemas.campaigns import CampaignMemberSummary


class AccountDeleteRequest(AppSchema):
    """Payload to delete the current account.

    The current password is required as a re-authentication step, so a
    stolen session alone cannot destroy the account. Deletion is
    irreversible.
    """

    password: str = Field(
        min_length=1,
        max_length=128,
        description="The account's current password, for re-authentication.",
    )


class ChangePasswordRequest(AppSchema):
    """Payload to change the signed-in user's password.

    The current password re-authenticates the request, so a stolen session
    alone cannot rotate it. ``new_password`` follows the shared account
    password rules.
    """

    current_password: str = Field(
        min_length=1,
        max_length=128,
        description="The account's current password, for re-authentication.",
    )
    new_password: Password


class ChangeEmailRequest(AppSchema):
    """Payload to request an email change.

    The new address is staged, not applied, until it is confirmed via the
    emailed link. The current password re-authenticates the request.
    """

    new_email: EmailStr = Field(
        description="The address to move the account to (kept private)."
    )
    current_password: str = Field(
        min_length=1,
        max_length=128,
        description="The account's current password, for re-authentication.",
    )


class AccountExportBook(AppSchema):
    """One of the user's owned books, with its content membership ids.

    Content is referenced by id rather than inlined: the export is a record
    of what the user has collected, not a copy of the SRD catalog.
    """

    id: uuid.UUID = Field(description="Unique identifier for the book.")
    name: str = Field(description="Display name of the book.")
    slug: str | None = Field(
        description="Stable handle for system books; null for user books."
    )
    description: str | None = Field(description="Longer description, if any.")
    is_public: bool = Field(
        description="Whether the book is readable by anyone."
    )
    is_system: bool = Field(
        description="Whether this is a read-only system book."
    )
    created_at: datetime = Field(description="When the book was created.")
    updated_at: datetime = Field(description="When the book was last updated.")
    monster_ids: list[uuid.UUID] = Field(
        description="Ids of the monsters collected in this book."
    )
    spell_ids: list[uuid.UUID] = Field(
        description="Ids of the spells collected in this book."
    )
    item_ids: list[uuid.UUID] = Field(
        description="Ids of the items collected in this book."
    )


class AccountExportSentInvite(AppSchema):
    """An invite the user sent from one of their campaigns.

    Carries the invitee's public handle only, never their email or id.
    """

    invitee: Author = Field(
        description="Public author projection of the invited user."
    )
    created_at: datetime = Field(description="When the invite was created.")
    expires_at: datetime = Field(
        description="When the invite lapses if not accepted (past if it has)."
    )


class AccountExportCampaign(AppSchema):
    """A campaign the user runs, with its shared books, members, and invites.

    Books are listed by id, like a book's content. Members and invites
    carry the other user's public handle only, never their email or id.
    """

    id: uuid.UUID = Field(description="Unique identifier for the campaign.")
    name: str = Field(description="Display name of the campaign.")
    slug: str | None = Field(
        description="Reserved for a stable handle; null, since campaigns "
        "are addressed by id."
    )
    description: str | None = Field(description="Longer description, if any.")
    created_at: datetime = Field(description="When the campaign was created.")
    updated_at: datetime = Field(
        description="When the campaign was last updated."
    )
    book_ids: list[uuid.UUID] = Field(
        description="Ids of the books enabled on the campaign."
    )
    members: list[CampaignMemberSummary] = Field(
        description="The campaign's members, by public handle."
    )
    invites: list[AccountExportSentInvite] = Field(
        description="Invites not yet answered, including any that have lapsed."
    )


class AccountExportMembership(AppSchema):
    """A campaign the user plays in.

    Only the campaign's name and its owner's public handle come with it,
    not the campaign's books or its other members.
    """

    id: uuid.UUID = Field(description="Unique identifier for the campaign.")
    name: str = Field(description="Display name of the campaign.")
    owner: Author = Field(
        description="Public author projection of the campaign's owner."
    )
    joined_at: datetime = Field(
        description="When the user joined (accepted their invite)."
    )


class AccountExportReceivedInvite(AppSchema):
    """An invite waiting for the user, not yet answered."""

    campaign_name: str = Field(description="Name of the campaign.")
    owner: Author = Field(
        description="Public author projection of the campaign's owner."
    )
    created_at: datetime = Field(description="When the invite was created.")
    expires_at: datetime = Field(
        description="When the invite lapses if not accepted (past if it has)."
    )


class AccountExport(AppSchema):
    """A portable copy of everything stored for the current account.

    Other users appear only by their public handle, never by email or id.
    """

    exported_at: datetime = Field(description="When this export was generated.")
    account: UserResponse = Field(
        description="The account record (the owner's own view)."
    )
    books: list[AccountExportBook] = Field(
        description="The books the account owns, with their content ids."
    )
    campaigns: list[AccountExportCampaign] = Field(
        description="The campaigns the account runs."
    )
    campaign_memberships: list[AccountExportMembership] = Field(
        description="The campaigns the account plays in."
    )
    campaign_invites: list[AccountExportReceivedInvite] = Field(
        description="Invites to the account not yet answered, including any "
        "that have lapsed."
    )
