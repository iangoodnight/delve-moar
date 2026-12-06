import { screen, waitFor, within } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';

import AccountCampaignDetail from '../campaign-detail';

const CAMPAIGN_ID = '22222222-2222-2222-2222-222222222222';

const OWNED = {
  id: CAMPAIGN_ID,
  name: 'Curse of Strahd',
  description: null,
  owner: { username: 'mara' },
  role: 'owner',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-06-27T00:00:00Z',
  memberCount: 3,
  bookCount: 0,
};

const PLAYED = { ...OWNED, role: 'member', owner: { username: 'theo' } };

const USER = {
  id: '11111111-1111-1111-1111-111111111111',
  username: 'mara',
  email: 'mara@example.com',
  emailVerified: true,
  preferences: { preferredEdition: null },
  createdAt: '2026-01-01T00:00:00Z',
};

const EMPTY_PAGE = {
  data: [],
  metadata: {
    resultset: { count: 0, offset: 0, limit: 100 },
    links: { prev: null, next: null },
  },
};

const DETAIL_URL = `/v1/campaigns/${CAMPAIGN_ID}`;
const MEMBERS_URL = `${DETAIL_URL}/members`;
const INVITES_URL = `${DETAIL_URL}/invites`;

const mock = new MockAdapter(apiClient);

function renderDetail() {
  return renderRouted(<AccountCampaignDetail />, {
    path: `/account/campaigns/${CAMPAIGN_ID}`,
    route: '/account/campaigns/:campaignId',
  });
}

// the DM's page also asks for their own books and the pending invites
function mockOwnedCampaign() {
  mock.onGet(DETAIL_URL).reply(200, OWNED, { ETag: '"v1"' });
  mock.onGet(`${DETAIL_URL}/books`).reply(200, EMPTY_PAGE);
  mock.onGet(MEMBERS_URL).reply(200, []);
  mock.onGet(INVITES_URL).reply(200, []);
  mock.onGet('/v1/books').reply(200, EMPTY_PAGE);
}

function mockPlayedCampaign() {
  mock.onGet(DETAIL_URL).reply(200, PLAYED, { ETag: '"v1"' });
  mock.onGet(`${DETAIL_URL}/books`).reply(200, EMPTY_PAGE);
  mock.onGet(MEMBERS_URL).reply(200, []);
}

function signIn() {
  document.cookie = 'dm_csrf=token';
  mock.onGet('/v1/auth/me').reply(200, USER);
}

afterEach(() => {
  mock.reset();
  document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

describe('AccountCampaignDetail', () => {
  it("offers the owner's own books for the campaign", async () => {
    mockOwnedCampaign();
    renderDetail();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Curse of Strahd' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: /manage books/i }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(
        mock.history.get.find(({ url }) => url === '/v1/books')?.params,
      ).toMatchObject({ scope: 'owned' });
    });
  });

  it("never asks for a player's own books", async () => {
    mockPlayedCampaign();
    renderDetail();

    expect(
      await screen.findByText("Your DM hasn't shared any books yet."),
    ).toBeInTheDocument();
    expect(mock.history.get.some(({ url }) => url === '/v1/books')).toBe(false);
  });

  it('shows the DM who has joined', async () => {
    mockOwnedCampaign();
    mock
      .onGet(MEMBERS_URL)
      .reply(200, [
        { user: { username: 'sable' }, joinedAt: '2026-07-02T12:00:00Z' },
      ]);
    renderDetail();

    const players = await screen.findByRole('region', { name: 'Players' });
    expect(await within(players).findByText('sable')).toBeInTheDocument();
  });

  it('gives the DM a way to invite players', async () => {
    mockOwnedCampaign();
    renderDetail();

    const players = await screen.findByRole('region', { name: 'Players' });
    expect(
      within(players).getByLabelText('Invite a player by username'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(mock.history.get.map(({ url }) => url)).toContain(INVITES_URL);
    });
  });

  it('gives a signed-in player a way to leave, and no invite field', async () => {
    signIn();
    mockPlayedCampaign();
    renderDetail();

    expect(
      await screen.findByRole('button', { name: 'Leave' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText('Invite a player by username'),
    ).not.toBeInTheDocument();
    expect(mock.history.get.map(({ url }) => url)).not.toContain(INVITES_URL);
  });

  it('says so when the campaign does not exist or is not shared', async () => {
    mock.onGet(DETAIL_URL).reply(404, {
      status: 404,
      errorCode: 'NOT_FOUND',
      developerMessage: 'campaign not found',
      userMessage: 'Not found.',
      moreInfo: '',
    });
    renderDetail();

    expect(await screen.findByText('Campaign not found.')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Back to campaigns' }),
    ).toHaveAttribute('href', '/account/campaigns');
  });

  it('has no accessibility violations', async () => {
    mockOwnedCampaign();
    const { container } = renderDetail();

    await screen.findByRole('button', { name: /manage books/i });
    expect(await axe(container)).toHaveNoViolations();
  });
});
