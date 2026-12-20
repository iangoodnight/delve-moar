import preview from '#.storybook/preview';
import { AddCard } from '@/components/ui/add-card';
import { Column } from '@/components/ui/layout';
import {
  DEMO_OWNED_CAMPAIGN,
  DEMO_PLAYER_CAMPAIGN,
  toDemoSummary,
} from '@/testing/fixtures/campaigns';

import { CampaignCard } from './campaign-card';
import { CampaignCardSkeleton } from './campaign-card-skeleton';
import { CampaignFormDialog } from './campaign-form-dialog';
import { withSeededQueries } from './campaign-story-helpers';

const meta = preview.meta({
  args: { campaign: toDemoSummary(DEMO_OWNED_CAMPAIGN) },
  component: CampaignCard,
  decorators: [
    withSeededQueries(),
    (Story) => (
      <Column gap="4" style={{ maxWidth: 360 }}>
        <Story />
      </Column>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'One campaign in the Campaigns grid. The name links to the ' +
          "campaign's page, where editing, deleting, and books live. The " +
          'badge says whether the reader runs it (DM) or plays in it.',
      },
    },
  },
  title: 'Features/Campaigns/CampaignCard',
});

export const RunByYou = meta.story();

export const PlayingIn = meta.story({
  args: { campaign: toDemoSummary(DEMO_PLAYER_CAMPAIGN) },
});

export const NoDescription = meta.story({
  args: {
    campaign: toDemoSummary({ ...DEMO_OWNED_CAMPAIGN, description: null }),
  },
});

export const LongContent = meta.story({
  args: {
    campaign: toDemoSummary({
      ...DEMO_PLAYER_CAMPAIGN,
      description:
        'A carnival, a feywild, and three hags with opinions. '.repeat(4),
      name: 'The Wild Beyond the Witchlight, the extended cut with every side quest',
    }),
  },
});

// a card you run, one you play in, and the add tile, as they stack on a phone
export const WithAddCard = meta.story({
  render: (args) => (
    <>
      <CampaignCard {...args} />
      <CampaignCard campaign={toDemoSummary(DEMO_PLAYER_CAMPAIGN)} />
      <CampaignFormDialog>
        <AddCard label="New campaign" />
      </CampaignFormDialog>
    </>
  ),
});

// the placeholder rendered while the list loads
export const Loading = meta.story({
  render: () => <CampaignCardSkeleton />,
});
