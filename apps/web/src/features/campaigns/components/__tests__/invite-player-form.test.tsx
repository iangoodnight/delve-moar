import { HttpStatus } from '@goodnight-dev/http';
import { isRecord } from '@goodnight-dev/predicate';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';
import { sentJson } from '@/testing/setup';

import {
  CAMPAIGN_ID,
  errorBody,
  QUILL_INVITE,
} from '../../__tests__/campaign-fixtures';
import { InvitePlayerForm } from '../invite-player-form';

const INVITES_URL = `/v1/campaigns/${CAMPAIGN_ID}/invites`;
const FIELD = 'Invite a player by username';

const mock = new MockAdapter(apiClient);

function postedHandle(): unknown {
  const body = sentJson(mock.history.post[0]);
  return isRecord(body) ? body['handle'] : undefined;
}

function renderForm() {
  return renderRouted(<InvitePlayerForm campaignId={CAMPAIGN_ID} />);
}

afterEach(() => {
  mock.reset();
});

describe('InvitePlayerForm', () => {
  it('invites a player by username, then clears the field for the next', async () => {
    const user = userEvent.setup();
    mock.onPost(INVITES_URL).reply(HttpStatus.CREATED, QUILL_INVITE);
    renderForm();

    await user.type(screen.getByLabelText(FIELD), 'quill');
    await user.click(screen.getByRole('button', { name: 'Invite' }));

    await expect(
      screen.findByText(/^Invited quill\./u),
    ).resolves.toBeInTheDocument();
    expect(postedHandle()).toBe('quill');
    expect(screen.getByLabelText(FIELD)).toHaveValue('');
  });

  it('takes a username the way people tend to write it', async () => {
    const user = userEvent.setup();
    mock.onPost(INVITES_URL).reply(HttpStatus.CREATED, QUILL_INVITE);
    renderForm();

    await user.type(screen.getByLabelText(FIELD), ' @Quill ');
    await user.click(screen.getByRole('button', { name: 'Invite' }));

    await waitFor(() => {
      expect(mock.history.post).toHaveLength(1);
    });
    expect(postedHandle()).toBe('quill');
  });

  it('checks the username before asking the server', async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(screen.getByLabelText(FIELD), 'no spaces');
    await user.click(screen.getByRole('button', { name: 'Invite' }));

    await expect(
      screen.findByText(
        'Use lowercase letters, numbers, hyphen, and underscore only.',
      ),
    ).resolves.toBeInTheDocument();
    expect(mock.history.post).toHaveLength(0);
  });

  it.each([
    [
      HttpStatus.NOT_FOUND,
      'RESOURCE_NOT_FOUND',
      'No one has the username quill.',
    ],
    [
      HttpStatus.BAD_REQUEST,
      'CANNOT_INVITE_SELF',
      "That's your own username. Invite your players by theirs.",
    ],
    [
      HttpStatus.CONFLICT,
      'ALREADY_MEMBER',
      'quill is already a player in this campaign.',
    ],
    [
      HttpStatus.CONFLICT,
      'ALREADY_INVITED',
      'quill already has an invite waiting.',
    ],
    [
      HttpStatus.TOO_MANY_REQUESTS,
      'RATE_LIMITED',
      'Too many invites at once. Wait a moment and try again.',
    ],
  ])(
    'explains a %i %s next to the field instead of in a toast',
    async (status, errorCode, message) => {
      const user = userEvent.setup();
      mock.onPost(INVITES_URL).reply(status, errorBody(status, errorCode));
      renderForm();

      await user.type(screen.getByLabelText(FIELD), 'quill');
      await user.click(screen.getByRole('button', { name: 'Invite' }));

      await expect(screen.findByText(message)).resolves.toBeInTheDocument();
      // the envelope's generic wording is what a toast would show
      expect(
        screen.queryByText('Something went wrong.'),
      ).not.toBeInTheDocument();
      expect(screen.getByLabelText(FIELD)).toHaveValue('quill');
    },
  );

  it('has no accessibility violations', async () => {
    const { container } = renderForm();

    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
