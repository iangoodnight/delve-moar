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
  id: CAMPAIGN_ID,
  name: 'Curse of Strahd',
  description: 'Gothic horror in Barovia.',
  owner: { username: 'mara' },
  role: 'owner',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-06-27T00:00:00Z',
  memberCount: 0,
  bookCount: 1,
};

export const MEMBER_CAMPAIGN: Campaign = {
  ...OWNED_CAMPAIGN,
  id: '33333333-3333-3333-3333-333333333333',
  name: 'Tomb of Annihilation',
  description: null,
  owner: { username: 'theo' },
  role: 'member',
  memberCount: 4,
  bookCount: 2,
};

// the list's projection of a detail: everything but the counts
export function toSummary(campaign: Campaign): CampaignSummary {
  const { id, name, description, owner, role, createdAt, updatedAt } = campaign;
  return { id, name, description, owner, role, createdAt, updatedAt };
}

export const STRAHD_BOOK: CampaignBook = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Curse of Strahd prep',
  slug: null,
  description: 'Barovia.',
  isPublic: false,
  isSystem: false,
  owner: { username: 'mara' },
  role: 'owner',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-06-27T00:00:00Z',
};

export const VAMPIRE_BOOK: CampaignBook = {
  ...STRAHD_BOOK,
  id: '44444444-4444-4444-4444-444444444444',
  name: 'Vampire spawn and friends',
  description: null,
};

// as the API sends them, sorted by handle
export const MEMBERS: readonly CampaignMember[] = [
  { user: { username: 'sable' }, joinedAt: '2026-07-02T12:00:00Z' },
  { user: { username: 'theo' }, joinedAt: '2026-06-30T12:00:00Z' },
];

export const QUILL_INVITE: CampaignInvite = {
  id: '66666666-6666-6666-6666-666666666666',
  campaignId: CAMPAIGN_ID,
  invitee: { username: 'quill' },
  createdAt: '2026-07-02T12:00:00Z',
  expiresAt: '2026-07-16T12:00:00Z',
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
  id: '88888888-8888-8888-8888-888888888888',
  campaignId: MEMBER_CAMPAIGN.id,
  campaignName: MEMBER_CAMPAIGN.name,
  owner: MEMBER_CAMPAIGN.owner,
  createdAt: '2026-07-03T12:00:00Z',
  expiresAt: '2026-07-17T12:00:00Z',
};

// the invitee's own invites, newest first like the API
export const MY_INVITES: readonly MyCampaignInvite[] = [
  TOMB_INVITE,
  {
    id: '99999999-9999-9999-9999-999999999999',
    campaignId: '55555555-5555-5555-5555-555555555555',
    campaignName: 'Heroes of the Sunken Road',
    owner: { username: 'wren' },
    createdAt: '2026-07-01T12:00:00Z',
    expiresAt: '2026-07-15T12:00:00Z',
  },
];

export function page<T>(data: readonly T[]) {
  return {
    data: [...data],
    metadata: {
      resultset: { count: data.length, offset: 0, limit: 100 },
      links: { prev: null, next: null },
    },
  };
}

// the API's ErrorResponse envelope, as the interceptor expects it
export function errorBody(status: number, errorCode: string) {
  return {
    status,
    errorCode,
    developerMessage: `${errorCode} (test)`,
    userMessage:
      status === 412
        ? 'This was changed since you loaded it. Reload it and try again.'
        : 'Something went wrong.',
    moreInfo: '',
  };
}
