import preview from '#.storybook/preview';
import { DEMO_BOOKS, DEMO_CAMPAIGN_ID } from '@/testing/fixtures/campaigns';
import { demoPage } from '@/testing/fixtures/page';

import { getCampaignBooksQueryOptions } from '../api';

import { CampaignBooks } from './campaign-books';
import { withSeededQueries } from './campaign-story-helpers';

const ENABLED = DEMO_BOOKS.slice(0, 2);
const BOOKS_KEY = getCampaignBooksQueryOptions(DEMO_CAMPAIGN_ID).queryKey;

const meta = preview.meta({
  args: { campaignId: DEMO_CAMPAIGN_ID },
  component: CampaignBooks,
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 720 }}>
        <Story />
      </div>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'The books a campaign shares with its players. The DM gets a ' +
          'Manage books menu of their own books, and a toggle applies at ' +
          'once; players get the list without the menu, each book linking ' +
          'to its read-only page. Storybook has no API, so a toggle here ' +
          'rolls back when its request fails.',
      },
    },
  },
  title: 'Features/Campaigns/CampaignBooks',
});

export const AsTheDm = meta.story({
  args: { manage: { ownedBooks: DEMO_BOOKS } },
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(BOOKS_KEY, demoPage(ENABLED));
    }),
  ],
});

export const AsTheDmWithNothingOn = meta.story({
  args: { manage: { ownedBooks: DEMO_BOOKS } },
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(BOOKS_KEY, demoPage([]));
    }),
  ],
});

export const AsTheDmWithNoBooks = meta.story({
  args: { manage: { ownedBooks: [] } },
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(BOOKS_KEY, demoPage([]));
    }),
  ],
});

export const AsAPlayer = meta.story({
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(BOOKS_KEY, demoPage(ENABLED));
    }),
  ],
});

export const AsAPlayerWithNothingShared = meta.story({
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(BOOKS_KEY, demoPage([]));
    }),
  ],
});
