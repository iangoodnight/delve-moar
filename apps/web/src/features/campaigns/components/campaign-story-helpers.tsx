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
          mutations: { retry: false },
          queries: { retry: false, staleTime: Infinity },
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
  bookCount: 2,
  createdAt: '2026-01-01T00:00:00Z',
  description: 'Gothic horror in the mists of Barovia. Sessions on Fridays.',
  id: DEMO_CAMPAIGN_ID,
  memberCount: 4,
  name: 'Curse of Strahd',
  owner: { username: 'mara' },
  role: 'owner',
  updatedAt: '2026-06-27T00:00:00Z',
};

export const DEMO_PLAYER_CAMPAIGN: Campaign = {
  ...DEMO_OWNED_CAMPAIGN,
  bookCount: 1,
  description: 'A death curse, a jungle, and far too many dinosaurs.',
  id: '33333333-3333-3333-3333-333333333333',
  memberCount: 5,
  name: 'Tomb of Annihilation',
  owner: { username: 'theo' },
  role: 'member',
};

export function toDemoSummary(campaign: Campaign): CampaignSummary {
  const { createdAt, description, id, name, owner, role, updatedAt } = campaign;
  return { createdAt, description, id, name, owner, role, updatedAt };
}

export const DEMO_BOOKS: readonly CampaignBook[] = [
  {
    createdAt: '2026-01-01T00:00:00Z',
    description: 'Stat blocks and items for the Barovia arc.',
    id: '11111111-1111-1111-1111-111111111111',
    isPublic: false,
    isSystem: false,
    name: 'Curse of Strahd prep',
    owner: { username: 'mara' },
    role: 'owner',
    slug: null,
    updatedAt: '2026-06-27T00:00:00Z',
  },
  {
    createdAt: '2026-02-01T00:00:00Z',
    description: null,
    id: '44444444-4444-4444-4444-444444444444',
    isPublic: false,
    isSystem: false,
    name: 'Vampire spawn and friends',
    owner: { username: 'mara' },
    role: 'owner',
    slug: null,
    updatedAt: '2026-06-01T00:00:00Z',
  },
  {
    createdAt: '2026-03-01T00:00:00Z',
    description: 'Ideas not ready for the table.',
    id: '55555555-5555-5555-5555-555555555555',
    isPublic: false,
    isSystem: false,
    name: 'Homebrew drafts',
    owner: { username: 'mara' },
    role: 'owner',
    slug: null,
    updatedAt: '2026-05-01T00:00:00Z',
  },
];

export const DEMO_MEMBERS: readonly CampaignMember[] = [
  { joinedAt: '2026-02-14T19:00:00Z', user: { username: 'quill' } },
  { joinedAt: '2026-01-09T19:00:00Z', user: { username: 'sable' } },
  { joinedAt: '2026-01-09T20:30:00Z', user: { username: 'theo' } },
  { joinedAt: '2026-03-03T18:15:00Z', user: { username: 'wren' } },
];

// the DM's view of invites still waiting, sorted by handle
export const DEMO_INVITES: readonly CampaignInvite[] = [
  {
    campaignId: DEMO_CAMPAIGN_ID,
    createdAt: '2026-06-20T19:00:00Z',
    expiresAt: '2026-07-04T19:00:00Z',
    id: '66666666-6666-6666-6666-666666666666',
    invitee: { username: 'bram' },
  },
  {
    campaignId: DEMO_CAMPAIGN_ID,
    createdAt: '2026-06-25T19:00:00Z',
    expiresAt: '2026-07-09T19:00:00Z',
    id: '77777777-7777-7777-7777-777777777777',
    invitee: { username: 'ondine' },
  },
];

// a reader's own invites, newest first
export const DEMO_MY_INVITES: readonly MyCampaignInvite[] = [
  {
    campaignId: '99999999-9999-9999-9999-999999999999',
    campaignName: 'Heroes of the Sunken Road',
    createdAt: '2026-06-26T19:00:00Z',
    expiresAt: '2026-07-10T19:00:00Z',
    id: '88888888-8888-8888-8888-888888888888',
    owner: { username: 'wren' },
  },
  {
    campaignId: DEMO_PLAYER_CAMPAIGN.id,
    campaignName: DEMO_PLAYER_CAMPAIGN.name,
    createdAt: '2026-06-21T19:00:00Z',
    expiresAt: '2026-07-05T19:00:00Z',
    id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    owner: DEMO_PLAYER_CAMPAIGN.owner,
  },
];

export function demoPage<T>(data: readonly T[]) {
  return {
    data: [...data],
    metadata: {
      links: { next: null, prev: null },
      resultset: { count: data.length, limit: 100, offset: 0 },
    },
  };
}
