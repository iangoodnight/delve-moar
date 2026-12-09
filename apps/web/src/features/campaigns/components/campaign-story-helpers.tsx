import type { Decorator } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';

import type {
  Campaign,
  CampaignBook,
  CampaignInvite,
  CampaignMember,
  CampaignSummary,
  MyCampaignInvite,
} from '../api';

// Campaign components read queries and mount mutation hooks. Seeding a fresh
// client's cache (and never treating it as stale) keeps stories off the
// network. The preview already supplies Theme and a MemoryRouter.
export function withSeededQueries(
  seed?: (queryClient: QueryClient) => void,
): Decorator {
  return function WithSeededQueries(Story) {
    const [queryClient] = useState(() => {
      const client = new QueryClient({
        defaultOptions: {
          queries: { retry: false, staleTime: Infinity },
          mutations: { retry: false },
        },
      });
      seed?.(client);
      return client;
    });
    return (
      <QueryClientProvider client={queryClient}>
        <Story />
      </QueryClientProvider>
    );
  };
}

export const DEMO_CAMPAIGN_ID = '22222222-2222-2222-2222-222222222222';

export const DEMO_OWNED_CAMPAIGN: Campaign = {
  id: DEMO_CAMPAIGN_ID,
  name: 'Curse of Strahd',
  description: 'Gothic horror in the mists of Barovia. Sessions on Fridays.',
  owner: { username: 'mara' },
  role: 'owner',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-06-27T00:00:00Z',
  memberCount: 4,
  bookCount: 2,
};

export const DEMO_PLAYER_CAMPAIGN: Campaign = {
  ...DEMO_OWNED_CAMPAIGN,
  id: '33333333-3333-3333-3333-333333333333',
  name: 'Tomb of Annihilation',
  description: 'A death curse, a jungle, and far too many dinosaurs.',
  owner: { username: 'theo' },
  role: 'member',
  memberCount: 5,
  bookCount: 1,
};

export function toDemoSummary(campaign: Campaign): CampaignSummary {
  const { id, name, description, owner, role, createdAt, updatedAt } = campaign;
  return { id, name, description, owner, role, createdAt, updatedAt };
}

export const DEMO_BOOKS: readonly CampaignBook[] = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Curse of Strahd prep',
    slug: null,
    description: 'Stat blocks and items for the Barovia arc.',
    isPublic: false,
    isSystem: false,
    owner: { username: 'mara' },
    role: 'owner',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-06-27T00:00:00Z',
  },
  {
    id: '44444444-4444-4444-4444-444444444444',
    name: 'Vampire spawn and friends',
    slug: null,
    description: null,
    isPublic: false,
    isSystem: false,
    owner: { username: 'mara' },
    role: 'owner',
    createdAt: '2026-02-01T00:00:00Z',
    updatedAt: '2026-06-01T00:00:00Z',
  },
  {
    id: '55555555-5555-5555-5555-555555555555',
    name: 'Homebrew drafts',
    slug: null,
    description: 'Ideas not ready for the table.',
    isPublic: false,
    isSystem: false,
    owner: { username: 'mara' },
    role: 'owner',
    createdAt: '2026-03-01T00:00:00Z',
    updatedAt: '2026-05-01T00:00:00Z',
  },
];

export const DEMO_MEMBERS: readonly CampaignMember[] = [
  { user: { username: 'quill' }, joinedAt: '2026-02-14T19:00:00Z' },
  { user: { username: 'sable' }, joinedAt: '2026-01-09T19:00:00Z' },
  { user: { username: 'theo' }, joinedAt: '2026-01-09T20:30:00Z' },
  { user: { username: 'wren' }, joinedAt: '2026-03-03T18:15:00Z' },
];

// the DM's view of invites still waiting, sorted by handle
export const DEMO_INVITES: readonly CampaignInvite[] = [
  {
    id: '66666666-6666-6666-6666-666666666666',
    campaignId: DEMO_CAMPAIGN_ID,
    invitee: { username: 'bram' },
    createdAt: '2026-06-20T19:00:00Z',
    expiresAt: '2026-07-04T19:00:00Z',
  },
  {
    id: '77777777-7777-7777-7777-777777777777',
    campaignId: DEMO_CAMPAIGN_ID,
    invitee: { username: 'ondine' },
    createdAt: '2026-06-25T19:00:00Z',
    expiresAt: '2026-07-09T19:00:00Z',
  },
];

// a reader's own invites, newest first
export const DEMO_MY_INVITES: readonly MyCampaignInvite[] = [
  {
    id: '88888888-8888-8888-8888-888888888888',
    campaignId: '99999999-9999-9999-9999-999999999999',
    campaignName: 'Heroes of the Sunken Road',
    owner: { username: 'wren' },
    createdAt: '2026-06-26T19:00:00Z',
    expiresAt: '2026-07-10T19:00:00Z',
  },
  {
    id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    campaignId: DEMO_PLAYER_CAMPAIGN.id,
    campaignName: DEMO_PLAYER_CAMPAIGN.name,
    owner: DEMO_PLAYER_CAMPAIGN.owner,
    createdAt: '2026-06-21T19:00:00Z',
    expiresAt: '2026-07-05T19:00:00Z',
  },
];

export function demoPage<T>(data: readonly T[]) {
  return {
    data: [...data],
    metadata: {
      resultset: { count: data.length, offset: 0, limit: 100 },
      links: { prev: null, next: null },
    },
  };
}
