import type { Meta, StoryObj } from '@storybook/react-vite';

import { getCampaignBooksQueryOptions } from '../api';

import { CampaignBooks } from './campaign-books';
import {
  DEMO_BOOKS,
  DEMO_CAMPAIGN_ID,
  demoPage,
  withSeededQueries,
} from './campaign-story-helpers';

const ENABLED = DEMO_BOOKS.slice(0, 2);
const BOOKS_KEY = getCampaignBooksQueryOptions(DEMO_CAMPAIGN_ID).queryKey;

const meta = {
  component: CampaignBooks,
  args: { campaignId: DEMO_CAMPAIGN_ID },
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
} satisfies Meta<typeof CampaignBooks>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AsTheDm: Story = {
  args: { manage: { ownedBooks: DEMO_BOOKS } },
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(BOOKS_KEY, demoPage(ENABLED));
    }),
  ],
};

export const AsTheDmWithNothingOn: Story = {
  args: { manage: { ownedBooks: DEMO_BOOKS } },
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(BOOKS_KEY, demoPage([]));
    }),
  ],
};

export const AsTheDmWithNoBooks: Story = {
  args: { manage: { ownedBooks: [] } },
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(BOOKS_KEY, demoPage([]));
    }),
  ],
};

export const AsAPlayer: Story = {
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(BOOKS_KEY, demoPage(ENABLED));
    }),
  ],
};

export const AsAPlayerWithNothingShared: Story = {
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(BOOKS_KEY, demoPage([]));
    }),
  ],
};
