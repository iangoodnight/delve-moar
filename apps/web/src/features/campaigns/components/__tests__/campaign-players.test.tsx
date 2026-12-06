import { screen, within } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';

import {
  CAMPAIGN_ID,
  errorBody,
  MEMBERS,
} from '../../__tests__/campaign-fixtures';
import { CampaignPlayers } from '../campaign-players';

const MEMBERS_URL = `/v1/campaigns/${CAMPAIGN_ID}/members`;

const mock = new MockAdapter(apiClient);

function renderPlayers() {
  return renderRouted(<CampaignPlayers campaignId={CAMPAIGN_ID} />);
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

  it('has no accessibility violations', async () => {
    mock.onGet(MEMBERS_URL).reply(200, MEMBERS);
    const { container } = renderPlayers();

    await screen.findByText('sable');
    expect(await axe(container)).toHaveNoViolations();
  });
});
