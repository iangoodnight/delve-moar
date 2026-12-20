import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';

import preview from '#.storybook/preview';
import { Column } from '@/components/ui/layout';

import type { MonsterSummary } from '../api/get-monsters';

import { MonsterCard } from './monster-card';
import { MonsterCardSkeleton } from './monster-card-skeleton';

const meta = preview.meta({
  component: MonsterCard,
  decorators: [
    (Story) => (
      <Column gap="3" style={{ maxWidth: '480px' }}>
        <Story />
      </Column>
    ),
    // the card prefetches its detail page on hover
    function WithQueryClient(Story) {
      const [queryClient] = useState(
        () =>
          new QueryClient({ defaultOptions: { queries: { retry: false } } }),
      );
      return (
        <QueryClientProvider client={queryClient}>
          <Story />
        </QueryClientProvider>
      );
    },
  ],
  parameters: {
    docs: {
      description: {
        component:
          'Single monster summary card. The full surface is a router link to the detail page. Used in the catalog grid on `/monsters`.',
      },
    },
  },
  title: 'Features/Monsters/MonsterCard',
});

const ADULT_RED_DRAGON: MonsterSummary = {
  challengeRating: '17',
  edition: '2014',
  id: 'deeb81cf-7762-428e-b86b-d60f7db33fb7',
  monsterType: 'dragon',
  name: 'Adult Red Dragon',
  slug: 'adult-red-dragon',
};

const TARRASQUE: MonsterSummary = {
  challengeRating: '30',
  edition: '2014',
  id: 'ebde252d-0ffd-4633-909d-88538ce73915',
  monsterType: 'monstrosity',
  name: 'Tarrasque',
  slug: 'tarrasque',
};

const KOBOLD: MonsterSummary = {
  challengeRating: '1/8',
  edition: '2014',
  id: '064966f4-f73b-46c6-ad95-6bf83ee165b2',
  monsterType: 'humanoid',
  name: 'Kobold',
  slug: 'kobold',
};

const SWARM: MonsterSummary = {
  challengeRating: '1/4',
  edition: '2014',
  id: '4df09db6-ba5d-4b51-bd95-f8c8e65ae064',
  monsterType: 'swarm of tiny beasts',
  name: 'Swarm of Rats',
  slug: 'swarm-of-rats',
};

const UNTYPED: MonsterSummary = {
  challengeRating: '5',
  edition: '2014',
  id: '55cd38aa-c3b2-4790-979b-fd240bbb5213',
  monsterType: null,
  name: 'Something Strange and Long-Named',
  slug: 'something-strange',
};

const GOBLIN_WARRIOR: MonsterSummary = {
  challengeRating: '1/4',
  edition: '2024',
  id: '3f1b7c0e-6d1a-4c55-9b55-2f7a3c7e9a01',
  monsterType: 'fey',
  name: 'Goblin Warrior',
  slug: 'goblin-warrior',
};

export const Default = meta.story({
  args: { monster: ADULT_RED_DRAGON },
});

export const Edition2024 = meta.story({
  args: { monster: GOBLIN_WARRIOR },
});

export const HighCR = meta.story({
  args: { monster: TARRASQUE },
});

export const FractionalCR = meta.story({
  args: { monster: KOBOLD },
});

export const MultiWordType = meta.story({
  args: { monster: SWARM },
});

export const UnknownType = meta.story({
  args: { monster: UNTYPED },
});

export const Grid = meta.story({
  render: () => (
    <>
      <MonsterCard monster={ADULT_RED_DRAGON} />
      <MonsterCard monster={TARRASQUE} />
      <MonsterCard monster={KOBOLD} />
      <MonsterCard monster={SWARM} />
      <MonsterCard monster={UNTYPED} />
      <MonsterCard monster={GOBLIN_WARRIOR} />
    </>
  ),
});

export const Loading = meta.story({
  render: () => <MonsterCardSkeleton />,
});

export const LoadingGrid = meta.story({
  render: () => (
    <>
      <MonsterCardSkeleton />
      <MonsterCardSkeleton />
      <MonsterCardSkeleton />
    </>
  ),
});
