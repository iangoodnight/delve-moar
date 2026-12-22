import { expect, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { DEMO_BOOK } from '@/testing/fixtures/books';
import { DEMO_BOOKS, DEMO_CAMPAIGN_ID } from '@/testing/fixtures/campaigns';
import { campaignBooks } from '@/testing/msw/campaigns';

import { CampaignBooks } from './campaign-books';

const ENABLED_COUNT = 2;
const ENABLED = DEMO_BOOKS.slice(0, ENABLED_COUNT);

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
          'to its read-only page. These stories answer no toggle, so a ' +
          'toggle here rolls back when its request fails.',
      },
    },
  },
  title: 'Features/Campaigns/CampaignBooks',
});

export const AsTheDm = meta.story({
  args: { manage: { ownedBooks: DEMO_BOOKS } },
  parameters: { msw: { handlers: [campaignBooks(ENABLED)] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(DEMO_BOOK.name)).toBeInTheDocument();
  },
});

export const AsTheDmWithNothingOn = meta.story({
  args: { manage: { ownedBooks: DEMO_BOOKS } },
  parameters: { msw: { handlers: [campaignBooks([])] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(/No books are turned on yet/u),
    ).toBeInTheDocument();
  },
});

export const AsTheDmWithNoBooks = meta.story({
  args: { manage: { ownedBooks: [] } },
  parameters: { msw: { handlers: [campaignBooks([])] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(/have any books yet/u),
    ).toBeInTheDocument();
  },
});

export const AsAPlayer = meta.story({
  parameters: { msw: { handlers: [campaignBooks(ENABLED)] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(DEMO_BOOK.name)).toBeInTheDocument();
  },
});

export const AsAPlayerWithNothingShared = meta.story({
  parameters: { msw: { handlers: [campaignBooks([])] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(/shared any books yet/u),
    ).toBeInTheDocument();
  },
});
