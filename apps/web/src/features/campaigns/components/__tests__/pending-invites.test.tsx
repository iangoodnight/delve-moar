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
  CAMPAIGN_ID,
  CAMPAIGN_INVITES,
  errorBody,
  QUILL_INVITE,
} from '../../__tests__/campaign-fixtures';
import { PendingInvites } from '../pending-invites';

const INVITES_URL = `/v1/campaigns/${CAMPAIGN_ID}/invites`;

const mock = new MockAdapter(apiClient);

function renderPending() {
  return renderRouted(
    <PendingInvites campaignId={CAMPAIGN_ID} fallbackRef={createRef()} />,
  );
}

afterEach(() => {
  mock.reset();
});

describe('PendingInvites', () => {
  it('lists who is invited, with the day each invite lapses', async () => {
    mock.onGet(INVITES_URL).reply(HttpStatus.OK, CAMPAIGN_INVITES);
    renderPending();

    const list = await screen.findByRole('list', { name: 'Invited' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(CAMPAIGN_INVITES.length);
    expect(rows[0]).toHaveTextContent(/^quill\s*Expires .*2026/u);
    expect(rows[1]).toHaveTextContent(/^wren\s*Expires .*2026/u);
  });

  it('shows nothing while no one is invited', async () => {
    mock.onGet(INVITES_URL).reply(HttpStatus.OK, []);
    renderPending();

    await waitFor(() => {
      expect(mock.history.get).toHaveLength(1);
    });
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('revokes an invite once the DM confirms', async () => {
    const user = userEvent.setup();
    mock
      .onGet(INVITES_URL)
      .replyOnce(HttpStatus.OK, CAMPAIGN_INVITES)
      .onGet(INVITES_URL)
      .reply(HttpStatus.OK, CAMPAIGN_INVITES.slice(1));
    mock
      .onDelete(`/v1/campaign-invites/${QUILL_INVITE.id}`)
      .reply(HttpStatus.NO_CONTENT);
    renderPending();

    await user.click(
      await screen.findByRole('button', { name: "Revoke quill's invite" }),
    );
    await expect(screen.findByRole('alertdialog')).resolves.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Revoke invite' }));

    await expect(
      screen.findByText('Invite for quill revoked.'),
    ).resolves.toBeInTheDocument();
    expect(mock.history.delete).toHaveLength(1);
    await waitFor(() => {
      const list = screen.getByRole('list', { name: 'Invited' });
      expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    });
  });

  it('keeps the invite when the DM cancels', async () => {
    const user = userEvent.setup();
    mock.onGet(INVITES_URL).reply(HttpStatus.OK, CAMPAIGN_INVITES);
    renderPending();

    await user.click(
      await screen.findByRole('button', { name: "Revoke quill's invite" }),
    );
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
    expect(mock.history.delete).toHaveLength(0);
  });

  it('shows an error state when the request fails', async () => {
    mock
      .onGet(INVITES_URL)
      .reply(
        HttpStatus.INTERNAL_SERVER_ERROR,
        errorBody(HttpStatus.INTERNAL_SERVER_ERROR, 'INTERNAL'),
      );
    renderPending();

    await expect(
      screen.findByText(/could not load the pending invites/iu),
    ).resolves.toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    mock.onGet(INVITES_URL).reply(HttpStatus.OK, CAMPAIGN_INVITES);
    const { container } = renderPending();

    await screen.findByText('quill');
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
