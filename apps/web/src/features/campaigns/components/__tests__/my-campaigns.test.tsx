import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, assert, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';

import {
  errorBody,
  MEMBER_CAMPAIGN,
  OWNED_CAMPAIGN,
  page,
  toSummary,
} from '../../__tests__/campaign-fixtures';
import { MyCampaigns } from '../my-campaigns';

const mock = new MockAdapter(apiClient);
const CAMPAIGNS = [toSummary(OWNED_CAMPAIGN), toSummary(MEMBER_CAMPAIGN)];

afterEach(() => {
  mock.reset();
});

describe('MyCampaigns', () => {
  it('shows the empty state when the user has no campaigns', async () => {
    mock.onGet('/v1/campaigns').reply(200, page([]));
    renderRouted(<MyCampaigns />);

    expect(
      await screen.findByRole('heading', { name: 'No campaigns yet' }),
    ).toBeInTheDocument();
  });

  it('renders a card for each campaign the user runs or plays in', async () => {
    mock.onGet('/v1/campaigns').reply(200, page(CAMPAIGNS));
    renderRouted(<MyCampaigns />);

    expect(
      await screen.findByRole('link', { name: 'Curse of Strahd' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Tomb of Annihilation' }),
    ).toBeInTheDocument();
  });

  it('closes the grid with a tile that opens the create dialog', async () => {
    const user = userEvent.setup();
    mock.onGet('/v1/campaigns').reply(200, page(CAMPAIGNS));
    renderRouted(<MyCampaigns />);

    await screen.findByRole('link', { name: 'Curse of Strahd' });
    // the header button comes first; the grid's add tile closes the list
    const newButtons = screen.getAllByRole('button', { name: 'New campaign' });
    expect(newButtons).toHaveLength(2);
    const addTile = newButtons.at(-1);
    assert(addTile !== undefined);
    await user.click(addTile);

    expect(
      await screen.findByRole('dialog', { name: 'New campaign' }),
    ).toBeInTheDocument();
  });

  it('shows an error state when the request fails', async () => {
    mock.onGet('/v1/campaigns').reply(500, errorBody(500, 'INTERNAL'));
    renderRouted(<MyCampaigns />);

    expect(
      await screen.findByText(/could not load your campaigns/i),
    ).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    mock.onGet('/v1/campaigns').reply(200, page(CAMPAIGNS));
    const { container } = renderRouted(<MyCampaigns />);

    await screen.findByRole('link', { name: 'Curse of Strahd' });
    expect(await axe(container)).toHaveNoViolations();
  });
});
