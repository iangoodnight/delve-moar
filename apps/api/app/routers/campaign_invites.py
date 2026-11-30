"""Invitations addressed to the current user (#176).

Invites at their canonical URI, ``/campaign-invites/{invite_id}``: the
invitee lists the invites waiting for them, and an invite reads back and is
deleted there, by its invitee (declining) or its campaign's owner (revoking).
Owners create and list a campaign's invites from the campaign side, and an
invitee accepts by joining the campaign's member collection (both in
``app.routers.campaigns``). Access goes through ``app.authz``
(``get_readable_invite``), so a stranger's, unknown, or expired invite is an
indistinguishable 404 and no invite's existence leaks.

The prefix is ``/campaign-invites`` rather than ``/campaigns/invites`` so the
literal path is not captured by the ``/campaigns/{campaign_id}`` route.
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, status
from sqlalchemy import select

from app.auth.dependencies import CurrentUser, require_csrf
from app.authz import get_readable_invite
from app.db import DbSession
from app.models import Campaign, CampaignInvite, User
from app.schemas.auth import Author
from app.schemas.campaigns import CampaignInviteSummary, MyCampaignInvite
from app.schemas.errors import ErrorResponse

router = APIRouter(prefix="/campaign-invites", tags=["Campaign Invites"])

_NOT_FOUND: dict[int | str, dict[str, Any]] = {
    status.HTTP_404_NOT_FOUND: {
        "model": ErrorResponse,
        "description": "Invite not found, expired, or not addressed to you",
    },
}


@router.get(
    "",
    response_model=list[MyCampaignInvite],
    summary="List my pending invites",
)
async def list_my_invites(
    db: DbSession, user: CurrentUser
) -> list[MyCampaignInvite]:
    """List the current user's pending, unexpired campaign invites.

    Each carries the campaign name and its owner's public handle, so the
    invitee knows who invited them and to what; no data about other members
    is exposed.
    """
    rows = await db.execute(
        select(CampaignInvite, Campaign.name, User.username)
        .join(Campaign, Campaign.id == CampaignInvite.campaign_id)
        .join(User, User.id == Campaign.owner_id)
        .where(
            CampaignInvite.invitee_user_id == user.id,
            CampaignInvite.expires_at > datetime.now(UTC),
        )
        .order_by(CampaignInvite.created_at.desc())
    )
    return [
        MyCampaignInvite(
            id=invite.id,
            campaign_id=invite.campaign_id,
            campaign_name=campaign_name,
            owner=Author(username=owner_handle),
            expires_at=invite.expires_at,
            created_at=invite.created_at,
        )
        for invite, campaign_name, owner_handle in rows
    ]


@router.get(
    "/{invite_id}",
    response_model=CampaignInviteSummary,
    summary="Get an invite",
    responses={
        status.HTTP_404_NOT_FOUND: {
            "model": ErrorResponse,
            "description": "Invite not found, expired, or not yours to see",
        },
    },
)
async def get_invite(
    invite_id: uuid.UUID, db: DbSession, user: CurrentUser
) -> CampaignInviteSummary:
    """Get a pending invite, as its invitee or its campaign's owner.

    The same view the owner gets when creating the invite. Anyone else, or
    an expired or unknown invite, is a 404.
    """
    invite = await get_readable_invite(db, invite_id, user)
    handle = await db.scalar(
        select(User.username).where(User.id == invite.invitee_user_id)
    )
    return CampaignInviteSummary(
        id=invite.id,
        campaign_id=invite.campaign_id,
        invitee=Author(username=handle or ""),
        expires_at=invite.expires_at,
        created_at=invite.created_at,
    )


@router.delete(
    "/{invite_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Decline or revoke an invite",
    dependencies=[Depends(require_csrf)],
    responses=_NOT_FOUND,
)
async def delete_invite(
    invite_id: uuid.UUID, db: DbSession, user: CurrentUser
) -> None:
    """Delete a pending invite: the invitee declines it, the owner revokes it.

    Anyone else, or an unknown or expired invite, is a 404, so deleting
    never confirms another user's invite exists.
    """
    invite = await get_readable_invite(db, invite_id, user)
    await db.delete(invite)
    await db.commit()
