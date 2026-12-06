import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';

import {
  CAMPAIGN_ID,
  CAMPAIGN_INVITES,
  errorBody,
  MEMBERS,
} from '../../__tests__/campaign-fixtures';
import { CampaignPlayers } from '../campaign-players';

const MEMBERS_URL = `/v1/campaigns/${CAMPAIGN_ID}/members`;
const INVITES_URL = `/v1/campaigns/${CAMPAIGN_ID}/invites`;

const mock = new MockAdapter(apiClient);

function renderPlayers({ canManage = false } = {}) {
  return renderRouted(
    <CampaignPlayers campaignId={CAMPAIGN_ID} canManage={canManage} />,
  );
}

afterEach(() => {
  mock.reset();
});

describe('CampaignPlayers', () => {
  it('lists each player with the day they joined', async () => {
    mock.onGet(MEMBERS_URL).reply(200, MEMBERS);
    renderPlayers();

    const section = await screen.findByRole('region', { name: 'Players' });
    const rows = await within(section).findAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/^sable\s*Joined .*2026$/);
    expect(rows[1]).toHaveTextContent(/^theo\s*Joined .*2026$/);
  });

  it('says so when no one has joined yet', async () => {
    mock.onGet(MEMBERS_URL).reply(200, []);
    renderPlayers();

    expect(
      await screen.findByText('No players have joined yet.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows an error state when the request fails', async () => {
    mock.onGet(MEMBERS_URL).reply(500, errorBody(500, 'INTERNAL'));
    renderPlayers();

    expect(
      await screen.findByText(/could not load this campaign's players/i),
    ).toBeInTheDocument();
  });

  it('gives players no invite or remove controls, and no invite list', async () => {
    mock.onGet(MEMBERS_URL).reply(200, MEMBERS);
    renderPlayers();

    await screen.findByText('sable');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /remove/i }),
    ).not.toBeInTheDocument();
    expect(mock.history.get.map(({ url }) => url)).not.toContain(INVITES_URL);
  });

  it('gives the DM an invite field and the pending invites', async () => {
    mock.onGet(MEMBERS_URL).reply(200, MEMBERS);
    mock.onGet(INVITES_URL).reply(200, CAMPAIGN_INVITES);
    renderPlayers({ canManage: true });

    expect(
      await screen.findByLabelText('Invite a player by username'),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('list', { name: 'Invited' }),
    ).toBeInTheDocument();
  });

  it('lets the DM remove a player once they confirm', async () => {
    const user = userEvent.setup();
    mock
      .onGet(MEMBERS_URL)
      .replyOnce(200, MEMBERS)
      .onGet(MEMBERS_URL)
      .reply(200, MEMBERS.slice(1));
    mock.onGet(INVITES_URL).reply(200, []);
    mock.onDelete(`${MEMBERS_URL}/sable`).reply(204);
    renderPlayers({ canManage: true });

    await user.click(
      await screen.findByRole('button', { name: 'Remove sable' }),
    );
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove player' }));

    expect(
      await screen.findByText('Removed sable from the campaign.'),
    ).toBeInTheDocument();
    expect(mock.history.delete).toHaveLength(1);
    const section = screen.getByRole('region', { name: 'Players' });
    await waitFor(() => {
      expect(within(section).getAllByRole('listitem')).toHaveLength(1);
    });
  });

  it('has no accessibility violations', async () => {
    mock.onGet(MEMBERS_URL).reply(200, MEMBERS);
    const { container } = renderPlayers();

    await screen.findByText('sable');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('has no accessibility violations with the DM controls', async () => {
    mock.onGet(MEMBERS_URL).reply(200, MEMBERS);
    mock.onGet(INVITES_URL).reply(200, CAMPAIGN_INVITES);
    const { container } = renderPlayers({ canManage: true });

    await screen.findByRole('list', { name: 'Invited' });
    expect(await axe(container)).toHaveNoViolations();
  });
});
