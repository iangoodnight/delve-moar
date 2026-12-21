import { createRef } from 'react';
import { expect, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { DEMO_MY_INVITES } from '@/testing/fixtures/campaigns';
import { myInvites } from '@/testing/msw/campaigns';

import { MyInvites } from './my-invites';

const meta = preview.meta({
  args: { fallbackRef: createRef<HTMLElement>() },
  component: MyInvites,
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
          'The invites waiting on the reader, shown above their campaigns: ' +
          'the campaign, the DM who sent it, and when it lapses, with ' +
          'Accept and Decline. Nothing renders when no invites are waiting.',
      },
    },
  },
  title: 'Features/Campaigns/MyInvites',
});

export const WithInvites = meta.story({
  parameters: { msw: { handlers: [myInvites(DEMO_MY_INVITES)] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Heroes of the Sunken Road'),
    ).toBeInTheDocument();
  },
});
