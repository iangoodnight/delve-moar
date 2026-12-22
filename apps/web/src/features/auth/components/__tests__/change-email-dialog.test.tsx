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

import { ChangeEmailDialog } from '../change-email-dialog';

const mock = new MockAdapter(apiClient);

const USER = {
  createdAt: '2026-01-01T00:00:00Z',
  email: 'mara@example.com',
  emailVerified: true,
  id: '11111111-1111-1111-1111-111111111111',
  pendingEmail: 'new@example.com',
  preferences: { preferredEdition: null },
  username: 'mara',
};

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Change email' }));
  return within(await screen.findByRole('dialog'));
}

function renderDialog() {
  return renderWithProvider(
    <MemoryRouter>
      <ChangeEmailDialog>
        <Button>Change email</Button>
      </ChangeEmailDialog>
    </MemoryRouter>,
  );
}

describe('ChangeEmailDialog', () => {
  afterEach(() => {
    mock.reset();
  });

  it('submits the new email and closes on success', async () => {
    const user = userEvent.setup();
    mock.onPut('/v1/account/email').reply(HttpStatus.OK, USER);
    renderDialog();

    const dialog = await openDialog(user);
    await user.type(dialog.getByLabelText('New email'), 'new@example.com');
    await user.type(dialog.getByLabelText('Current password'), 'oldpassword');
    await user.click(
      dialog.getByRole('button', { name: 'Send confirmation link' }),
    );

    await waitFor(() => {
      const request = mock.history.put.find(
        (entry) => entry.url === '/v1/account/email',
      );
      expect(request).toBeDefined();
      expect(JSON.parse(request?.data as string)).toStrictEqual({
        currentPassword: 'oldpassword',
        newEmail: 'new@example.com',
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('shows an inline error when the address is already taken', async () => {
    const user = userEvent.setup();
    mock.onPut('/v1/account/email').reply(HttpStatus.CONFLICT, {
      developerMessage: "Email 'taken@example.com' is already registered.",
      errorCode: 'EMAIL_TAKEN',
      moreInfo: '',
      status: HttpStatus.CONFLICT,
      userMessage: 'That email is already registered.',
    });
    renderDialog();

    const dialog = await openDialog(user);
    await user.type(dialog.getByLabelText('New email'), 'taken@example.com');
    await user.type(dialog.getByLabelText('Current password'), 'oldpassword');
    await user.click(
      dialog.getByRole('button', { name: 'Send confirmation link' }),
    );

    await expect(
      screen.findByText('That email is already registered.'),
    ).resolves.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('has no accessibility violations with the dialog open', async () => {
    const user = userEvent.setup();
    const { baseElement } = renderDialog();
    await openDialog(user);
    await expect(axe(baseElement)).resolves.toHaveNoViolations();
  });
});
