import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderWithProvider } from '@/testing/setup';

import { AccountDangerZone } from '../account-danger-zone';

const mock = new MockAdapter(apiClient);

const createObjectURL = vi.fn<(object: Blob | MediaSource) => string>(
  () => 'blob:mock',
);

async function openDeleteDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Delete account' }));
  return within(await screen.findByRole('alertdialog'));
}

function renderDangerZone() {
  document.cookie = 'dm_csrf=token';
  return renderWithProvider(
    <MemoryRouter>
      <AccountDangerZone />
    </MemoryRouter>,
  );
}

describe('AccountDangerZone', () => {
  beforeEach(() => {
    // jsdom implements neither of these; the export handler needs both.
    createObjectURL.mockClear();
    URL.createObjectURL = createObjectURL;
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue(undefined);
  });

  afterEach(() => {
    mock.reset();
    vi.restoreAllMocks();
    document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('downloads the export when Export my data is clicked', async () => {
    const user = userEvent.setup();
    mock.onGet('/v1/account/export').reply(HttpStatus.OK, {
      account: {},
      books: [],
      exportedAt: '2026-01-01T00:00:00Z',
    });
    renderDangerZone();

    await user.click(screen.getByRole('button', { name: 'Export my data' }));

    await waitFor(() => {
      expect(
        mock.history.get.some(
          (request) => request.url === '/v1/account/export',
        ),
      ).toBe(true);
    });
    expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(expect.any(Blob));
  });

  it('deletes the account with the confirmed password', async () => {
    const user = userEvent.setup();
    mock.onDelete('/v1/account').reply(HttpStatus.NO_CONTENT);
    renderDangerZone();

    const dialog = await openDeleteDialog(user);
    await user.type(dialog.getByLabelText('Current password'), 'hunter2');
    await user.click(dialog.getByRole('button', { name: 'Delete account' }));

    await waitFor(() => {
      const request = mock.history.delete.find(
        (entry) => entry.url === '/v1/account',
      );
      expect(request).toBeDefined();
      expect(JSON.parse(request?.data as string)).toStrictEqual({
        password: 'hunter2',
      });
    });
  });

  it('shows an inline error and stays open on a wrong password', async () => {
    const user = userEvent.setup();
    mock.onDelete('/v1/account').reply(HttpStatus.FORBIDDEN, {
      developerMessage: 'Re-authentication password is incorrect.',
      errorCode: 'INVALID_PASSWORD',
      moreInfo: '',
      status: HttpStatus.FORBIDDEN,
      userMessage: 'That password is incorrect.',
    });
    renderDangerZone();

    const dialog = await openDeleteDialog(user);
    await user.type(dialog.getByLabelText('Current password'), 'wrong');
    await user.click(dialog.getByRole('button', { name: 'Delete account' }));

    await expect(
      screen.findByText('That password is incorrect.'),
    ).resolves.toBeInTheDocument();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('says that deleting the account deletes the campaigns it runs', async () => {
    const user = userEvent.setup();
    renderDangerZone();

    await openDeleteDialog(user);

    // the description is what screen readers announce with the dialog
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveAccessibleDescription(/the campaigns you run/u);
    expect(dialog).toHaveAccessibleDescription(/campaigns you play in/u);
  });

  it('has no accessibility violations with the dialog open', async () => {
    const user = userEvent.setup();
    const { baseElement } = renderDangerZone();

    await openDeleteDialog(user);

    await expect(axe(baseElement)).resolves.toHaveNoViolations();
  });
});
