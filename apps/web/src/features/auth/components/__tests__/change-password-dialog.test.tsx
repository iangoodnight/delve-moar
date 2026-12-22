import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api-client';
import { renderWithProvider } from '@/testing/setup';

import { ChangePasswordDialog } from '../change-password-dialog';

const mock = new MockAdapter(apiClient);

async function fill(
  container: HTMLElement,
  user: ReturnType<typeof userEvent.setup>,
  { confirm, current }: Readonly<{ confirm: string; current: string }>,
) {
  const dialog = within(container);
  await user.type(dialog.getByLabelText('Current password'), current);
  await user.type(dialog.getByLabelText('New password'), 'newpassword1');
  await user.type(dialog.getByLabelText('Confirm new password'), confirm);
}

async function openDialog(
  user: ReturnType<typeof userEvent.setup>,
): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: 'Change password' }));
  return await screen.findByRole('dialog');
}

function renderDialog() {
  return renderWithProvider(
    <MemoryRouter>
      <ChangePasswordDialog>
        <Button>Change password</Button>
      </ChangePasswordDialog>
    </MemoryRouter>,
  );
}

describe('ChangePasswordDialog', () => {
  afterEach(() => {
    mock.reset();
  });

  it('submits the current and new password and closes on success', async () => {
    const user = userEvent.setup();
    mock.onPut('/v1/account/password').reply(HttpStatus.NO_CONTENT);
    renderDialog();

    const container = await openDialog(user);
    await fill(container, user, {
      confirm: 'newpassword1',
      current: 'oldpassword',
    });
    await user.click(
      within(container).getByRole('button', { name: 'Change password' }),
    );

    await waitFor(() => {
      const request = mock.history.put.find(
        (entry) => entry.url === '/v1/account/password',
      );
      expect(request).toBeDefined();
      expect(JSON.parse(request?.data as string)).toStrictEqual({
        currentPassword: 'oldpassword',
        newPassword: 'newpassword1',
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('shows an inline error on a wrong current password and stays open', async () => {
    const user = userEvent.setup();
    mock.onPut('/v1/account/password').reply(HttpStatus.FORBIDDEN, {
      developerMessage: 'Re-authentication password is incorrect.',
      errorCode: 'INVALID_PASSWORD',
      moreInfo: '',
      status: HttpStatus.FORBIDDEN,
      userMessage: 'That password is incorrect.',
    });
    renderDialog();

    const container = await openDialog(user);
    await fill(container, user, { confirm: 'newpassword1', current: 'wrong' });
    await user.click(
      within(container).getByRole('button', { name: 'Change password' }),
    );

    await expect(
      screen.findByText('That password is incorrect.'),
    ).resolves.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('rejects mismatched new passwords without a request', async () => {
    const user = userEvent.setup();
    mock.onPut('/v1/account/password').reply(HttpStatus.NO_CONTENT);
    renderDialog();

    const container = await openDialog(user);
    await fill(container, user, {
      confirm: 'different1',
      current: 'oldpassword',
    });
    await user.click(
      within(container).getByRole('button', { name: 'Change password' }),
    );

    await expect(
      screen.findByText('Passwords do not match.'),
    ).resolves.toBeInTheDocument();
    expect(
      mock.history.put.some(
        (request) => request.url === '/v1/account/password',
      ),
    ).toBe(false);
  });

  it('has no accessibility violations with the dialog open', async () => {
    const user = userEvent.setup();
    const { baseElement } = renderDialog();
    await openDialog(user);
    await expect(axe(baseElement)).resolves.toHaveNoViolations();
  });
});
