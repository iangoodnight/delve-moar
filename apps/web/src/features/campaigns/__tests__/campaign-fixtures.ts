import type { components } from '@delvemoar/api-types';
import { HttpStatus } from '@goodnight-dev/http';

import type {
  Campaign,
  CampaignBook,
  CampaignInvite,
  CampaignMember,
  CampaignSummary,
  MyCampaignInvite,
} from '../api';

export const CAMPAIGN_ID = '22222222-2222-2222-2222-222222222222';

export const OWNED_CAMPAIGN: Campaign = {
  bookCount: 1,
  createdAt: '2026-01-01T00:00:00Z',
  description: 'Gothic horror in Barovia.',
  id: CAMPAIGN_ID,
  memberCount: 0,
  name: 'Curse of Strahd',
  owner: { username: 'mara' },
  role: 'owner',
  updatedAt: '2026-06-27T00:00:00Z',
};

export const MEMBER_CAMPAIGN: Campaign = {
  ...OWNED_CAMPAIGN,
  bookCount: 2,
  description: null,
  id: '33333333-3333-3333-3333-333333333333',
  memberCount: 4,
  name: 'Tomb of Annihilation',
  owner: { username: 'theo' },
  role: 'member',
};

// the list's projection of a detail: everything but the counts
export function toSummary(campaign: Campaign): CampaignSummary {
  const { createdAt, description, id, name, owner, role, updatedAt } = campaign;
  return { createdAt, description, id, name, owner, role, updatedAt };
}

export const STRAHD_BOOK: CampaignBook = {
  createdAt: '2026-01-01T00:00:00Z',
  description: 'Barovia.',
  id: '11111111-1111-1111-1111-111111111111',
  isPublic: false,
  isSystem: false,
  name: 'Curse of Strahd prep',
  owner: { username: 'mara' },
  role: 'owner',
  slug: null,
  updatedAt: '2026-06-27T00:00:00Z',
};

export const VAMPIRE_BOOK: CampaignBook = {
  ...STRAHD_BOOK,
  description: null,
  id: '44444444-4444-4444-4444-444444444444',
  name: 'Vampire spawn and friends',
};

// as the API sends them, sorted by handle
export const MEMBERS: readonly CampaignMember[] = [
  { joinedAt: '2026-07-02T12:00:00Z', user: { username: 'sable' } },
  { joinedAt: '2026-06-30T12:00:00Z', user: { username: 'theo' } },
];

export const QUILL_INVITE: CampaignInvite = {
  campaignId: CAMPAIGN_ID,
  createdAt: '2026-07-02T12:00:00Z',
  expiresAt: '2026-07-16T12:00:00Z',
  id: '66666666-6666-6666-6666-666666666666',
  invitee: { username: 'quill' },
};

// the owner's view of who is invited, sorted by handle like the API
export const CAMPAIGN_INVITES: readonly CampaignInvite[] = [
  QUILL_INVITE,
  {
    ...QUILL_INVITE,
    id: '77777777-7777-7777-7777-777777777777',
    invitee: { username: 'wren' },
  },
];

export const TOMB_INVITE: MyCampaignInvite = {
  campaignId: MEMBER_CAMPAIGN.id,
  campaignName: MEMBER_CAMPAIGN.name,
  createdAt: '2026-07-03T12:00:00Z',
  expiresAt: '2026-07-17T12:00:00Z',
  id: '88888888-8888-8888-8888-888888888888',
  owner: MEMBER_CAMPAIGN.owner,
};

// the invitee's own invites, newest first like the API
export const MY_INVITES: readonly MyCampaignInvite[] = [
  TOMB_INVITE,
  {
    campaignId: '55555555-5555-5555-5555-555555555555',
    campaignName: 'Heroes of the Sunken Road',
    createdAt: '2026-07-01T12:00:00Z',
    expiresAt: '2026-07-15T12:00:00Z',
    id: '99999999-9999-9999-9999-999999999999',
    owner: { username: 'wren' },
  },
];

// the API's ErrorResponse envelope, as the interceptor expects it
export function errorBody(
  status: number,
  errorCode: string,
): components['schemas']['ErrorResponse'] {
  return {
    developerMessage: `${errorCode} (test)`,
    errorCode,
    moreInfo: '',
    status,
    userMessage:
      status === HttpStatus.PRECONDITION_FAILED
        ? 'This was changed since you loaded it. Reload it and try again.'
        : 'Something went wrong.',
  };
}

export function page<T>(data: readonly T[]): {
  readonly data: readonly T[];
  readonly metadata: components['schemas']['MetadataEnvelope'];
} {
  return {
    data: [...data],
    metadata: {
      links: { next: null, prev: null },
      resultset: { count: data.length, limit: 100, offset: 0 },
    },
  };
}
