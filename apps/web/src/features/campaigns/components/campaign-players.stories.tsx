import preview from '#.storybook/preview';
import {
  DEMO_CAMPAIGN_ID,
  DEMO_INVITES,
  DEMO_MEMBERS,
} from '@/testing/fixtures/campaigns';

import {
  getCampaignInvitesQueryOptions,
  getCampaignMembersQueryOptions,
} from '../api';

import { CampaignPlayers } from './campaign-players';
import { withSeededQueries } from './campaign-story-helpers';

const MEMBERS_KEY = getCampaignMembersQueryOptions(DEMO_CAMPAIGN_ID).queryKey;
const INVITES_KEY = getCampaignInvitesQueryOptions(DEMO_CAMPAIGN_ID).queryKey;

const meta = preview.meta({
  args: { campaignId: DEMO_CAMPAIGN_ID },
  component: CampaignPlayers,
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
          "A campaign's roster: the players who have joined, by handle, " +
          'with the day each joined. The DM and the players see the same ' +
          'list, which never includes the DM. The DM also gets a field to ' +
          'invite players by username, a Remove action on each player, and ' +
          'the invites still waiting, each with a Revoke action.',
      },
    },
  },
  title: 'Features/Campaigns/CampaignPlayers',
});

export const WithPlayers = meta.story({
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(MEMBERS_KEY, [...DEMO_MEMBERS]);
    }),
  ],
});

export const NoPlayersYet = meta.story({
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(MEMBERS_KEY, []);
    }),
  ],
});

export const AsTheDm = meta.story({
  args: { canManage: true },
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(MEMBERS_KEY, [...DEMO_MEMBERS]);
      client.setQueryData(INVITES_KEY, [...DEMO_INVITES]);
    }),
  ],
});

export const AsTheDmWithNoOneYet = meta.story({
  args: { canManage: true },
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(MEMBERS_KEY, []);
      client.setQueryData(INVITES_KEY, []);
    }),
  ],
});
