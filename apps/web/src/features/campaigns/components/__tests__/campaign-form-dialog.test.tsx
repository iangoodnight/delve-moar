import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderRouted } from '@/testing/render-routed';

import {
  CAMPAIGN_ID,
  errorBody,
  OWNED_CAMPAIGN,
} from '../../__tests__/campaign-fixtures';
import type { CampaignVersion } from '../../api';
import { CampaignFormDialog } from '../campaign-form-dialog';

// the PATCH that met a stale ETag, then its retry
const PATCH_AND_RETRY = 2;

const URL = `/v1/campaigns/${CAMPAIGN_ID}`;
const VERSION: CampaignVersion = { body: OWNED_CAMPAIGN, etag: '"v1"' };

const mock = new MockAdapter(apiClient);

async function open(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Open' }));
  return within(await screen.findByRole('dialog'));
}

function patchBody(index: number): unknown {
  return JSON.parse(mock.history.patch[index]?.data as string);
}

function renderDialog(campaign?: CampaignVersion) {
  return renderRouted(
    <CampaignFormDialog {...(campaign !== undefined && { campaign })}>
      <button type="button">Open</button>
    </CampaignFormDialog>,
    {
      destinations: {
        '/account/campaigns/:campaignId': <p>Campaign page</p>,
      },
    },
  );
}

afterEach(() => {
  mock.reset();
});

describe('CampaignFormDialog (create)', () => {
  it('creates the campaign and opens its page', async () => {
    const user = userEvent.setup();
    mock.onPost('/v1/campaigns').reply(HttpStatus.CREATED, OWNED_CAMPAIGN);
    renderDialog();

    const dialog = await open(user);
    await user.type(dialog.getByLabelText('Name'), 'Curse of Strahd');
    await user.type(dialog.getByLabelText('Description'), 'Barovia.');
    await user.click(dialog.getByRole('button', { name: 'Create campaign' }));

    await expect(
      screen.findByText('Campaign page'),
    ).resolves.toBeInTheDocument();
    expect(JSON.parse(mock.history.post[0]?.data as string)).toStrictEqual({
      description: 'Barovia.',
      name: 'Curse of Strahd',
    });
  });

  it('sends a blank description as null', async () => {
    const user = userEvent.setup();
    mock.onPost('/v1/campaigns').reply(HttpStatus.CREATED, OWNED_CAMPAIGN);
    renderDialog();

    const dialog = await open(user);
    await user.type(dialog.getByLabelText('Name'), 'Curse of Strahd');
    await user.click(dialog.getByRole('button', { name: 'Create campaign' }));

    await waitFor(() => {
      expect(mock.history.post).toHaveLength(1);
    });
    expect(JSON.parse(mock.history.post[0]?.data as string)).toStrictEqual({
      description: null,
      name: 'Curse of Strahd',
    });
  });

  it('blocks a nameless campaign with a validation error', async () => {
    const user = userEvent.setup();
    renderDialog();

    const dialog = await open(user);
    await user.click(dialog.getByRole('button', { name: 'Create campaign' }));

    await expect(
      screen.findByText('Enter a name.'),
    ).resolves.toBeInTheDocument();
    expect(mock.history.post).toHaveLength(0);
  });

  it('has no accessibility violations when open', async () => {
    const user = userEvent.setup();
    renderDialog();

    await open(user);
    await expect(axe(screen.getByRole('dialog'))).resolves.toHaveNoViolations();
  });
});

// opens the dialog and renames the campaign, the usual edit in these tests
async function rename(user: ReturnType<typeof userEvent.setup>, to: string) {
  const dialog = await open(user);
  const name = dialog.getByLabelText('Name');
  await user.clear(name);
  await user.type(name, to);
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  return dialog;
}

describe('CampaignFormDialog (edit)', () => {
  it('pre-fills the fields and saves on the ETag it opened with', async () => {
    const user = userEvent.setup();
    mock
      .onPatch(URL)
      .reply(
        HttpStatus.OK,
        { ...OWNED_CAMPAIGN, name: 'Renamed' },
        { ETag: '"v2"' },
      );
    renderDialog(VERSION);

    const dialog = await open(user);
    const name = dialog.getByLabelText('Name');
    expect(name).toHaveValue('Curse of Strahd');
    expect(dialog.getByLabelText('Description')).toHaveValue(
      'Gothic horror in Barovia.',
    );
    await user.clear(name);
    await user.type(name, 'Renamed');
    await user.click(dialog.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const headers = mock.history.patch[0]?.headers;
    expect(headers?.['If-Match']).toBe('"v1"');
    expect(headers?.['Content-Type']).toBe('application/merge-patch+json');
  });

  it('sends only the fields the user changed', async () => {
    const user = userEvent.setup();
    mock
      .onPatch(URL)
      .reply(
        HttpStatus.OK,
        { ...OWNED_CAMPAIGN, name: 'Renamed' },
        { ETag: '"v2"' },
      );
    renderDialog(VERSION);

    await rename(user, 'Renamed');

    await waitFor(() => {
      expect(mock.history.patch).toHaveLength(1);
    });
    expect(patchBody(0)).toStrictEqual({ name: 'Renamed' });
  });

  it('clears the description with null', async () => {
    const user = userEvent.setup();
    mock
      .onPatch(URL)
      .reply(
        HttpStatus.OK,
        { ...OWNED_CAMPAIGN, description: null },
        { ETag: '"v2"' },
      );
    renderDialog(VERSION);

    const dialog = await open(user);
    await user.clear(dialog.getByLabelText('Description'));
    await user.click(dialog.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(mock.history.patch).toHaveLength(1);
    });
    expect(patchBody(0)).toStrictEqual({ description: null });
  });

  it('closes without a request when nothing changed', async () => {
    const user = userEvent.setup();
    renderDialog(VERSION);

    const dialog = await open(user);
    await user.click(dialog.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(mock.history.patch).toHaveLength(0);
  });

  it('merges quietly when another tab changed a field this edit leaves alone', async () => {
    const user = userEvent.setup();
    const theirs = {
      ...OWNED_CAMPAIGN,
      description: 'Changed in another tab.',
    };
    mock
      .onPatch(URL)
      .replyOnce(
        HttpStatus.PRECONDITION_FAILED,
        errorBody(HttpStatus.PRECONDITION_FAILED, 'PRECONDITION_FAILED'),
      )
      .onPatch(URL)
      .replyOnce(HttpStatus.OK, { ...theirs, name: 'Mine' }, { ETag: '"v3"' });
    mock.onGet(URL).reply(HttpStatus.OK, theirs, { ETag: '"v2"' });
    renderDialog(VERSION);

    await rename(user, 'Mine');

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(mock.history.patch).toHaveLength(PATCH_AND_RETRY);
    expect(mock.history.patch[1]?.headers?.['If-Match']).toBe('"v2"');
    expect(patchBody(1)).toStrictEqual({ name: 'Mine' });
  });

  it('explains a clash on the same field, refreshes the rest, and saves on request', async () => {
    const user = userEvent.setup();
    const theirs = {
      ...OWNED_CAMPAIGN,
      description: 'Their description.',
      name: 'Renamed in another tab',
    };
    mock
      .onPatch(URL)
      .replyOnce(
        HttpStatus.PRECONDITION_FAILED,
        errorBody(HttpStatus.PRECONDITION_FAILED, 'PRECONDITION_FAILED'),
      )
      .onPatch(URL)
      .replyOnce(HttpStatus.OK, { ...theirs, name: 'Mine' }, { ETag: '"v3"' });
    mock.onGet(URL).reply(HttpStatus.OK, theirs, { ETag: '"v2"' });
    renderDialog(VERSION);

    const dialog = await rename(user, 'Mine');

    await expect(
      dialog.findByText(/changed while you were editing/iu),
    ).resolves.toBeInTheDocument();
    expect(dialog.getByLabelText('Name')).toHaveValue('Mine');
    expect(dialog.getByLabelText('Description')).toHaveValue(
      'Their description.',
    );
    expect(mock.history.patch).toHaveLength(1);

    await user.click(dialog.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(mock.history.patch[1]?.headers?.['If-Match']).toBe('"v2"');
    expect(patchBody(1)).toStrictEqual({ name: 'Mine' });
  });

  it('clears the conflict notice when the dialog is reopened', async () => {
    const user = userEvent.setup();
    mock
      .onPatch(URL)
      .reply(
        HttpStatus.PRECONDITION_FAILED,
        errorBody(HttpStatus.PRECONDITION_FAILED, 'PRECONDITION_FAILED'),
      );
    mock
      .onGet(URL)
      .reply(
        HttpStatus.OK,
        { ...OWNED_CAMPAIGN, name: 'Theirs' },
        { ETag: '"v2"' },
      );
    renderDialog(VERSION);

    const first = await rename(user, 'Mine');
    await first.findByText(/changed while you were editing/iu);
    await user.click(first.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const second = await open(user);
    expect(
      second.queryByText(/changed while you were editing/iu),
    ).not.toBeInTheDocument();
  });

  it('has no accessibility violations with the conflict notice showing', async () => {
    const user = userEvent.setup();
    mock
      .onPatch(URL)
      .reply(
        HttpStatus.PRECONDITION_FAILED,
        errorBody(HttpStatus.PRECONDITION_FAILED, 'PRECONDITION_FAILED'),
      );
    mock
      .onGet(URL)
      .reply(
        HttpStatus.OK,
        { ...OWNED_CAMPAIGN, name: 'Theirs' },
        { ETag: '"v2"' },
      );
    renderDialog(VERSION);

    const dialog = await rename(user, 'Mine');
    await dialog.findByText(/changed while you were editing/iu);

    await expect(axe(screen.getByRole('dialog'))).resolves.toHaveNoViolations();
  });
});
