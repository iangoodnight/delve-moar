import { Theme } from '@radix-ui/themes';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { createTestQueryClient } from '@/testing/setup';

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

const EMPTY_PAGE = {
  data: [],
  metadata: {
    resultset: { count: 0, offset: 0, limit: 100 },
    links: { prev: null, next: null },
  },
};

const MEMBERS_URL = `/v1/campaigns/${CAMPAIGN_ID}/members`;

const mock = new MockAdapter(apiClient);

function renderDetail() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <HelmetProvider>
        <Theme>
          <MemoryRouter initialEntries={[`/account/campaigns/${CAMPAIGN_ID}`]}>
            <Routes>
              <Route
                element={<AccountCampaignDetail />}
                path="/account/campaigns/:campaignId"
              />
            </Routes>
          </MemoryRouter>
        </Theme>
      </HelmetProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  mock.reset();
});

describe('AccountCampaignDetail', () => {
  it("offers the owner's own books for the campaign", async () => {
    mock
      .onGet(`/v1/campaigns/${CAMPAIGN_ID}`)
      .reply(200, OWNED, { ETag: '"v1"' });
    mock.onGet(`/v1/campaigns/${CAMPAIGN_ID}/books`).reply(200, EMPTY_PAGE);
    mock.onGet(MEMBERS_URL).reply(200, []);
    mock.onGet('/v1/books').reply(200, EMPTY_PAGE);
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
    mock
      .onGet(`/v1/campaigns/${CAMPAIGN_ID}`)
      .reply(200, { ...OWNED, role: 'member', owner: { username: 'theo' } });
    mock.onGet(`/v1/campaigns/${CAMPAIGN_ID}/books`).reply(200, EMPTY_PAGE);
    mock.onGet(MEMBERS_URL).reply(200, []);
    renderDetail();

    expect(
      await screen.findByText("Your DM hasn't shared any books yet."),
    ).toBeInTheDocument();
    expect(mock.history.get.some(({ url }) => url === '/v1/books')).toBe(false);
  });

  it('shows the DM who has joined', async () => {
    mock
      .onGet(`/v1/campaigns/${CAMPAIGN_ID}`)
      .reply(200, OWNED, { ETag: '"v1"' });
    mock.onGet(`/v1/campaigns/${CAMPAIGN_ID}/books`).reply(200, EMPTY_PAGE);
    mock.onGet('/v1/books').reply(200, EMPTY_PAGE);
    mock
      .onGet(MEMBERS_URL)
      .reply(200, [
        { user: { username: 'sable' }, joinedAt: '2026-07-02T12:00:00Z' },
      ]);
    renderDetail();

    const players = await screen.findByRole('region', { name: 'Players' });
    expect(await within(players).findByText('sable')).toBeInTheDocument();
  });

  it('says so when the campaign does not exist or is not shared', async () => {
    mock.onGet(`/v1/campaigns/${CAMPAIGN_ID}`).reply(404, {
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
    mock
      .onGet(`/v1/campaigns/${CAMPAIGN_ID}`)
      .reply(200, OWNED, { ETag: '"v1"' });
    mock.onGet(`/v1/campaigns/${CAMPAIGN_ID}/books`).reply(200, EMPTY_PAGE);
    mock.onGet(MEMBERS_URL).reply(200, []);
    mock.onGet('/v1/books').reply(200, EMPTY_PAGE);
    const { container } = renderDetail();

    await screen.findByRole('button', { name: /manage books/i });
    expect(await axe(container)).toHaveNoViolations();
  });
});
