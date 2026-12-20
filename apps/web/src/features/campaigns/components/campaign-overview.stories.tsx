import preview from '#.storybook/preview';
import {
  DEMO_OWNED_CAMPAIGN,
  DEMO_PLAYER_CAMPAIGN,
} from '@/testing/fixtures/campaigns';

import { CampaignOverview } from './campaign-overview';
import { withSeededQueries } from './campaign-story-helpers';

const meta = preview.meta({
  args: { campaign: { body: DEMO_OWNED_CAMPAIGN, etag: '"demo"' } },
  component: CampaignOverview,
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
});

export const AsTheDm = meta.story();

export const AsAPlayer = meta.story({
  args: {
    campaign: { body: DEMO_PLAYER_CAMPAIGN, etag: '"demo"' },
    viewerHandle: 'sable',
  },
});
