import { createRef } from 'react';

import preview from '#.storybook/preview';
import { DEMO_MY_INVITES } from '@/testing/fixtures/campaigns';

import { getMyInvitesQueryOptions } from '../api';

import { withSeededQueries } from './campaign-story-helpers';
import { MyInvites } from './my-invites';

const MY_INVITES_KEY = getMyInvitesQueryOptions().queryKey;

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
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(MY_INVITES_KEY, [...DEMO_MY_INVITES]);
    }),
  ],
});
