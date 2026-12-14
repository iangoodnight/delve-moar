import type { Meta, StoryObj } from '@storybook/react-vite';

import { withSeededQueries } from './campaign-story-helpers';
import { CampaignsEmptyState } from './campaigns-empty-state';

const meta = {
  component: CampaignsEmptyState,
  decorators: [
    withSeededQueries(),
    (Story) => (
      <div style={{ maxWidth: 640, width: '100%' }}>
        <Story />
      </div>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'Shown on Campaigns when the reader neither runs nor plays in ' +
          'one. The call to action opens the same create dialog as the ' +
          'header button.',
      },
    },
  },
  title: 'Features/Campaigns/CampaignsEmptyState',
} satisfies Meta<typeof CampaignsEmptyState>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
