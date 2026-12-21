import { expect, within } from 'storybook/test';

import preview from '#.storybook/preview';
import {
  DEMO_CAMPAIGN_ID,
  DEMO_INVITES,
  DEMO_MEMBERS,
} from '@/testing/fixtures/campaigns';
import { campaignInvites, campaignMembers } from '@/testing/msw/campaigns';

import { CampaignPlayers } from './campaign-players';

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
  parameters: { msw: { handlers: [campaignMembers(DEMO_MEMBERS)] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('quill')).toBeInTheDocument();
  },
});

export const NoPlayersYet = meta.story({
  parameters: { msw: { handlers: [campaignMembers([])] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('No players have joined yet.'),
    ).toBeInTheDocument();
  },
});

export const AsTheDm = meta.story({
  args: { canManage: true },
  parameters: {
    msw: {
      handlers: [campaignMembers(DEMO_MEMBERS), campaignInvites(DEMO_INVITES)],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('quill')).toBeInTheDocument();
    await expect(await canvas.findByText('bram')).toBeInTheDocument();
  },
});

export const AsTheDmWithNoOneYet = meta.story({
  args: { canManage: true },
  parameters: { msw: { handlers: [campaignMembers([]), campaignInvites([])] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('No players have joined yet.'),
    ).toBeInTheDocument();
  },
});
