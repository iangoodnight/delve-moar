import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, assert, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';

import {
  errorBody,
  MEMBER_CAMPAIGN,
  MY_INVITES,
  OWNED_CAMPAIGN,
  page,
  TOMB_INVITE,
  toSummary,
} from '../../__tests__/campaign-fixtures';
import type { MyCampaignInvite } from '../../api/get-my-invites';
import { MyCampaigns } from '../my-campaigns';

const mock = new MockAdapter(apiClient);
const CAMPAIGNS = [toSummary(OWNED_CAMPAIGN), toSummary(MEMBER_CAMPAIGN)];
const MY_INVITES_URL = '/v1/campaign-invites';
const DECLINE_TOMB = 'Decline the invite to Tomb of Annihilation';

// the reader's invites as the server holds them: declining one takes it out.
// each response is a copy, as over the wire
function serveMyInvites(invites: MyCampaignInvite[]) {
  mock.onGet(MY_INVITES_URL).reply(() => [HttpStatus.OK, [...invites]]);
  mock.onDelete(/\/v1\/campaign-invites\/.+/u).reply(({ url }) => {
    const index = invites.findIndex(({ id }) => url?.endsWith(id) === true);
    if (index !== -1) {
      invites.splice(index, 1);
    }
    return [HttpStatus.NO_CONTENT];
  });
}

beforeEach(() => {
  // most readers have no invites waiting; tests that need some override this
  mock.onGet(MY_INVITES_URL).reply(HttpStatus.OK, []);
});

afterEach(() => {
  mock.reset();
});

describe('MyCampaigns', () => {
  it('shows the invites waiting on the reader above their campaigns', async () => {
    mock.onGet(MY_INVITES_URL).reply(HttpStatus.OK, [TOMB_INVITE]);
    mock.onGet('/v1/campaigns').reply(HttpStatus.OK, page(CAMPAIGNS));
    renderRouted(<MyCampaigns />);

    const invites = await screen.findByRole('region', { name: 'Invites' });
    const firstCampaign = await screen.findByRole('link', {
      name: 'Curse of Strahd',
    });
    expect(
      invites.compareDocumentPosition(firstCampaign) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('shows the empty state when the user has no campaigns', async () => {
    mock.onGet('/v1/campaigns').reply(HttpStatus.OK, page([]));
    renderRouted(<MyCampaigns />);

    await expect(
      screen.findByRole('heading', { name: 'No campaigns yet' }),
    ).resolves.toBeInTheDocument();
  });

  it('renders a card for each campaign the user runs or plays in', async () => {
    mock.onGet('/v1/campaigns').reply(HttpStatus.OK, page(CAMPAIGNS));
    renderRouted(<MyCampaigns />);

    await expect(
      screen.findByRole('link', { name: 'Curse of Strahd' }),
    ).resolves.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Tomb of Annihilation' }),
    ).toBeInTheDocument();
  });

  it('closes the grid with a tile that opens the create dialog', async () => {
    const user = userEvent.setup();
    mock.onGet('/v1/campaigns').reply(HttpStatus.OK, page(CAMPAIGNS));
    renderRouted(<MyCampaigns />);

    await screen.findByRole('link', { name: 'Curse of Strahd' });
    // the header button comes first; the grid's add tile closes the list
    const newButtons = screen.getAllByRole('button', { name: 'New campaign' });
    const headerAndTile = 2;
    expect(newButtons).toHaveLength(headerAndTile);
    const newCampaignTile = newButtons.at(-1);
    assert(newCampaignTile !== undefined);
    await user.click(newCampaignTile);

    await expect(
      screen.findByRole('dialog', { name: 'New campaign' }),
    ).resolves.toBeInTheDocument();
  });

  it('shows an error state when the request fails', async () => {
    mock
      .onGet('/v1/campaigns')
      .reply(
        HttpStatus.INTERNAL_SERVER_ERROR,
        errorBody(HttpStatus.INTERNAL_SERVER_ERROR, 'INTERNAL'),
      );
    renderRouted(<MyCampaigns />);

    await expect(
      screen.findByText(/could not load your campaigns/iu),
    ).resolves.toBeInTheDocument();
  });

  it("moves focus to the next invite's Decline button once one is declined", async () => {
    const user = userEvent.setup();
    serveMyInvites([...MY_INVITES]);
    mock.onGet('/v1/campaigns').reply(HttpStatus.OK, page(CAMPAIGNS));
    renderRouted(<MyCampaigns />);

    await user.click(await screen.findByRole('button', { name: DECLINE_TOMB }));
    await user.click(
      await screen.findByRole('button', { name: 'Decline invite' }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole('button', {
          name: 'Decline the invite to Heroes of the Sunken Road',
        }),
      ).toHaveFocus();
    });
  });

  it('moves focus to the Campaigns heading once the last invite is declined', async () => {
    const user = userEvent.setup();
    serveMyInvites([TOMB_INVITE]);
    mock.onGet('/v1/campaigns').reply(HttpStatus.OK, page(CAMPAIGNS));
    renderRouted(<MyCampaigns />);

    await user.click(await screen.findByRole('button', { name: DECLINE_TOMB }));
    await user.click(
      await screen.findByRole('button', { name: 'Decline invite' }),
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Campaigns' })).toHaveFocus();
    });
    expect(
      screen.queryByRole('region', { name: 'Invites' }),
    ).not.toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    mock.onGet('/v1/campaigns').reply(HttpStatus.OK, page(CAMPAIGNS));
    const { container } = renderRouted(<MyCampaigns />);

    await screen.findByRole('link', { name: 'Curse of Strahd' });
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
