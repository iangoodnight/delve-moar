import type { Meta, StoryObj } from '@storybook/react-vite';

import { CampaignOverview } from './campaign-overview';
import {
  DEMO_OWNED_CAMPAIGN,
  DEMO_PLAYER_CAMPAIGN,
  withSeededQueries,
} from './campaign-story-helpers';

const meta = {
  component: CampaignOverview,
  args: { campaign: { body: DEMO_OWNED_CAMPAIGN, etag: '"demo"' } },
  decorators: [withSeededQueries()],
  parameters: {
    docs: {
      description: {
        component:
          "The head of a campaign's page: its name, who runs it, how many " +
          'players and books it has, edit and delete for the DM, and leave ' +
          'for a player.',
      },
    },
  },
  title: 'Features/Campaigns/CampaignOverview',
} satisfies Meta<typeof CampaignOverview>;

export default meta;

type Story = StoryObj<typeof meta>;

export const AsTheDm: Story = {};

export const AsAPlayer: Story = {
  args: {
    campaign: { body: DEMO_PLAYER_CAMPAIGN, etag: '"demo"' },
    viewerHandle: 'sable',
  },
};
