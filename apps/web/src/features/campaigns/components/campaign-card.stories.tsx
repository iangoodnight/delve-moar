import type { Meta, StoryObj } from '@storybook/react-vite';

import { AddCard } from '@/components/ui/add-card';
import { Column } from '@/components/ui/layout';

import { CampaignCard } from './campaign-card';
import { CampaignCardSkeleton } from './campaign-card-skeleton';
import { CampaignFormDialog } from './campaign-form-dialog';
import {
  DEMO_OWNED_CAMPAIGN,
  DEMO_PLAYER_CAMPAIGN,
  toDemoSummary,
  withSeededQueries,
} from './campaign-story-helpers';

const meta = {
  component: CampaignCard,
  args: { campaign: toDemoSummary(DEMO_OWNED_CAMPAIGN) },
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
} satisfies Meta<typeof CampaignCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const RunByYou: Story = {};

export const PlayingIn: Story = {
  args: { campaign: toDemoSummary(DEMO_PLAYER_CAMPAIGN) },
};

export const NoDescription: Story = {
  args: {
    campaign: toDemoSummary({ ...DEMO_OWNED_CAMPAIGN, description: null }),
  },
};

export const LongContent: Story = {
  args: {
    campaign: toDemoSummary({
      ...DEMO_PLAYER_CAMPAIGN,
      name: 'The Wild Beyond the Witchlight, the extended cut with every side quest',
      description:
        'A carnival, a feywild, and three hags with opinions. '.repeat(4),
    }),
  },
};

// a card you run, one you play in, and the add tile, as they stack on a phone
export const WithAddCard: Story = {
  render: (args) => (
    <>
      <CampaignCard {...args} />
      <CampaignCard campaign={toDemoSummary(DEMO_PLAYER_CAMPAIGN)} />
      <CampaignFormDialog>
        <AddCard label="New campaign" />
      </CampaignFormDialog>
    </>
  ),
};

// the placeholder rendered while the list loads
export const Loading: Story = {
  render: () => <CampaignCardSkeleton />,
};
