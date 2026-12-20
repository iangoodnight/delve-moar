import preview from '#.storybook/preview';

import { withSeededQueries } from './campaign-story-helpers';
import { CampaignsEmptyState } from './campaigns-empty-state';

const meta = preview.meta({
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
});

export const Default = meta.story();
