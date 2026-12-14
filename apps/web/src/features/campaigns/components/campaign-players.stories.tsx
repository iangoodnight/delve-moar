import type { Meta, StoryObj } from '@storybook/react-vite';

import {
  getCampaignInvitesQueryOptions,
  getCampaignMembersQueryOptions,
} from '../api';

import { CampaignPlayers } from './campaign-players';
import {
  DEMO_CAMPAIGN_ID,
  DEMO_INVITES,
  DEMO_MEMBERS,
  withSeededQueries,
} from './campaign-story-helpers';

const MEMBERS_KEY = getCampaignMembersQueryOptions(DEMO_CAMPAIGN_ID).queryKey;
const INVITES_KEY = getCampaignInvitesQueryOptions(DEMO_CAMPAIGN_ID).queryKey;

const meta = {
  component: CampaignPlayers,
  args: { campaignId: DEMO_CAMPAIGN_ID },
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
} satisfies Meta<typeof CampaignPlayers>;

export default meta;

type Story = StoryObj<typeof meta>;

export const WithPlayers: Story = {
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(MEMBERS_KEY, [...DEMO_MEMBERS]);
    }),
  ],
};

export const NoPlayersYet: Story = {
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(MEMBERS_KEY, []);
    }),
  ],
};

export const AsTheDm: Story = {
  args: { canManage: true },
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(MEMBERS_KEY, [...DEMO_MEMBERS]);
      client.setQueryData(INVITES_KEY, [...DEMO_INVITES]);
    }),
  ],
};

export const AsTheDmWithNoOneYet: Story = {
  args: { canManage: true },
  decorators: [
    withSeededQueries((client) => {
      client.setQueryData(MEMBERS_KEY, []);
      client.setQueryData(INVITES_KEY, []);
    }),
  ],
};
