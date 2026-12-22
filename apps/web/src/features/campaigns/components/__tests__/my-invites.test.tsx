import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { createRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';

import {
  errorBody,
  MY_INVITES,
  TOMB_INVITE,
} from '../../__tests__/campaign-fixtures';
import { MyInvites } from '../my-invites';

const MY_INVITES_URL = '/v1/campaign-invites';
const ACCEPT_TOMB = 'Accept the invite to Tomb of Annihilation';
const DECLINE_TOMB = 'Decline the invite to Tomb of Annihilation';

const mock = new MockAdapter(apiClient);

function renderMyInvites() {
  return renderRouted(<MyInvites fallbackRef={createRef()} />, {
    destinations: { '/account/campaigns/:campaignId': <p>Campaign page</p> },
  });
}

afterEach(() => {
  mock.reset();
});

describe('MyInvites', () => {
  it('lists the invites waiting on the reader: the campaign, its DM, and when each lapses', async () => {
    mock.onGet(MY_INVITES_URL).reply(HttpStatus.OK, MY_INVITES);
    renderMyInvites();

    const section = await screen.findByRole('region', { name: 'Invites' });
    const rows = within(section).getAllByRole('listitem');
    expect(rows).toHaveLength(MY_INVITES.length);
    expect(rows[0]).toHaveTextContent(
      /^Tomb of Annihilation\s*theo invited you\. Expires .*2026\./u,
    );
    expect(rows[1]).toHaveTextContent(/^Heroes of the Sunken Road/u);
  });

  it('shows nothing when no invites are waiting', async () => {
    mock.onGet(MY_INVITES_URL).reply(HttpStatus.OK, []);
    renderMyInvites();

    await waitFor(() => {
      expect(mock.history.get).toHaveLength(1);
    });
    expect(
      screen.queryByRole('region', { name: 'Invites' }),
    ).not.toBeInTheDocument();
  });

  it('accepts an invite and opens the campaign', async () => {
    const user = userEvent.setup();
    mock.onGet(MY_INVITES_URL).reply(HttpStatus.OK, MY_INVITES);
    mock
      .onPost(`/v1/campaigns/${TOMB_INVITE.campaignId}/members`)
      .reply(HttpStatus.CREATED, {
        joinedAt: '2026-07-04T12:00:00Z',
        user: { username: 'mara' },
      });
    renderMyInvites();

    await user.click(await screen.findByRole('button', { name: ACCEPT_TOMB }));

    expect(await screen.findByText('Campaign page')).toBeInTheDocument();
    expect(JSON.parse(String(mock.history.post[0]?.data))).toEqual({
      inviteId: TOMB_INVITE.id,
    });
  });

  it('declines an invite once the reader confirms', async () => {
    const user = userEvent.setup();
    mock
      .onGet(MY_INVITES_URL)
      .replyOnce(HttpStatus.OK, MY_INVITES)
      .onGet(MY_INVITES_URL)
      .reply(HttpStatus.OK, MY_INVITES.slice(1));
    mock
      .onDelete(`/v1/campaign-invites/${TOMB_INVITE.id}`)
      .reply(HttpStatus.NO_CONTENT);
    renderMyInvites();

    await user.click(await screen.findByRole('button', { name: DECLINE_TOMB }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Decline invite' }));

    expect(
      await screen.findByText('Declined the invite to "Tomb of Annihilation".'),
    ).toBeInTheDocument();
    expect(mock.history.delete).toHaveLength(1);
    await waitFor(() => {
      const section = screen.getByRole('region', { name: 'Invites' });
      expect(within(section).getAllByRole('listitem')).toHaveLength(1);
    });
  });

  it('keeps the invite when the reader cancels', async () => {
    const user = userEvent.setup();
    mock.onGet(MY_INVITES_URL).reply(HttpStatus.OK, MY_INVITES);
    renderMyInvites();

    await user.click(await screen.findByRole('button', { name: DECLINE_TOMB }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(mock.history.delete).toHaveLength(0);
  });

  it('shows an error state when the request fails', async () => {
    mock
      .onGet(MY_INVITES_URL)
      .reply(
        HttpStatus.INTERNAL_SERVER_ERROR,
        errorBody(HttpStatus.INTERNAL_SERVER_ERROR, 'INTERNAL'),
      );
    renderMyInvites();

    expect(
      await screen.findByText(/could not load your invites/iu),
    ).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    mock.onGet(MY_INVITES_URL).reply(HttpStatus.OK, MY_INVITES);
    const { container } = renderMyInvites();

    await screen.findByRole('region', { name: 'Invites' });
    expect(await axe(container)).toHaveNoViolations();
  });
});
