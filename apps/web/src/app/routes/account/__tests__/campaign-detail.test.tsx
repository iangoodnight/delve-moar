import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor, within } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';

import AccountCampaignDetail from '../campaign-detail';

const CAMPAIGN_ID = '22222222-2222-2222-2222-222222222222';

const OWNED = {
  bookCount: 0,
  createdAt: '2026-01-01T00:00:00Z',
  description: null,
  id: CAMPAIGN_ID,
  memberCount: 3,
  name: 'Curse of Strahd',
  owner: { username: 'mara' },
  role: 'owner',
  updatedAt: '2026-06-27T00:00:00Z',
};

const PLAYED = { ...OWNED, owner: { username: 'theo' }, role: 'member' };

const USER = {
  createdAt: '2026-01-01T00:00:00Z',
  email: 'mara@example.com',
  emailVerified: true,
  id: '11111111-1111-1111-1111-111111111111',
  preferences: { preferredEdition: null },
  username: 'mara',
};

const EMPTY_PAGE = {
  data: [],
  metadata: {
    links: { next: null, prev: null },
    resultset: { count: 0, limit: 100, offset: 0 },
  },
};

const DETAIL_URL = `/v1/campaigns/${CAMPAIGN_ID}`;
const MEMBERS_URL = `${DETAIL_URL}/members`;
const INVITES_URL = `${DETAIL_URL}/invites`;

const mock = new MockAdapter(apiClient);

// the DM's page also asks for their own books and the pending invites
function mockOwnedCampaign() {
  mock.onGet(DETAIL_URL).reply(HttpStatus.OK, OWNED, { ETag: '"v1"' });
  mock.onGet(`${DETAIL_URL}/books`).reply(HttpStatus.OK, EMPTY_PAGE);
  mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, []);
  mock.onGet(INVITES_URL).reply(HttpStatus.OK, []);
  mock.onGet('/v1/books').reply(HttpStatus.OK, EMPTY_PAGE);
}

function mockPlayedCampaign() {
  mock.onGet(DETAIL_URL).reply(HttpStatus.OK, PLAYED, { ETag: '"v1"' });
  mock.onGet(`${DETAIL_URL}/books`).reply(HttpStatus.OK, EMPTY_PAGE);
  mock.onGet(MEMBERS_URL).reply(HttpStatus.OK, []);
}

function renderDetail() {
  return renderRouted(<AccountCampaignDetail />, {
    path: `/account/campaigns/${CAMPAIGN_ID}`,
    route: '/account/campaigns/:campaignId',
  });
}

function signIn() {
  document.cookie = 'dm_csrf=token';
  mock.onGet('/v1/auth/me').reply(HttpStatus.OK, USER);
}

afterEach(() => {
  mock.reset();
  document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

describe('AccountCampaignDetail', () => {
  it("offers the owner's own books for the campaign", async () => {
    mockOwnedCampaign();
    renderDetail();

    await expect(
      screen.findByRole('heading', { level: 1, name: 'Curse of Strahd' }),
    ).resolves.toBeInTheDocument();
    await expect(
      screen.findByRole('button', { name: /manage books/iu }),
    ).resolves.toBeInTheDocument();
    await waitFor(() => {
      expect(
        mock.history.get.find(({ url }) => url === '/v1/books')?.params,
      ).toMatchObject({ scope: 'owned' });
    });
  });

  it("never asks for a player's own books", async () => {
    mockPlayedCampaign();
    renderDetail();

    await expect(
      screen.findByText("Your DM hasn't shared any books yet."),
    ).resolves.toBeInTheDocument();
    expect(mock.history.get.some(({ url }) => url === '/v1/books')).toBe(false);
  });

  it('shows the DM who has joined', async () => {
    mockOwnedCampaign();
    mock
      .onGet(MEMBERS_URL)
      .reply(HttpStatus.OK, [
        { joinedAt: '2026-07-02T12:00:00Z', user: { username: 'sable' } },
      ]);
    renderDetail();

    const players = await screen.findByRole('region', { name: 'Players' });
    await expect(
      within(players).findByText('sable'),
    ).resolves.toBeInTheDocument();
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

    await expect(
      screen.findByRole('button', { name: 'Leave' }),
    ).resolves.toBeInTheDocument();
    expect(
      screen.queryByLabelText('Invite a player by username'),
    ).not.toBeInTheDocument();
    expect(mock.history.get.map(({ url }) => url)).not.toContain(INVITES_URL);
  });

  it('says so when the campaign does not exist or is not shared', async () => {
    mock.onGet(DETAIL_URL).reply(HttpStatus.NOT_FOUND, {
      developerMessage: 'campaign not found',
      errorCode: 'NOT_FOUND',
      moreInfo: '',
      status: HttpStatus.NOT_FOUND,
      userMessage: 'Not found.',
    });
    renderDetail();

    await expect(
      screen.findByText('Campaign not found.'),
    ).resolves.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Back to campaigns' }),
    ).toHaveAttribute('href', '/account/campaigns');
  });

  it('has no accessibility violations', async () => {
    mockOwnedCampaign();
    const { container } = renderDetail();

    await screen.findByRole('button', { name: /manage books/iu });
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
