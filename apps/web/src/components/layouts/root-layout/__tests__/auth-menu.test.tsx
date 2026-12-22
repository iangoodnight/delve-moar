import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient } from '@/lib/api-client';
import { renderWithProvider } from '@/testing/setup';

import { NavCountsContext } from '../../nav-counts';
import { AuthMenu } from '../auth-menu';

const mock = new MockAdapter(apiClient);

const USER = {
  createdAt: '2026-01-01T00:00:00Z',
  email: 'mara@example.com',
  emailVerified: true,
  id: '11111111-1111-1111-1111-111111111111',
  preferences: { preferredEdition: null },
  username: 'mara',
};

function renderAuthMenu(pendingInvites = 0) {
  return renderWithProvider(
    <NavCountsContext value={{ pendingInvites }}>
      <MemoryRouter>
        <AuthMenu />
      </MemoryRouter>
    </NavCountsContext>,
  );
}

describe('AuthMenu', () => {
  afterEach(() => {
    mock.reset();
    document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('says how many invites are waiting, on the trigger and on Campaigns', async () => {
    const user = userEvent.setup();
    document.cookie = 'dm_csrf=token';
    mock.onGet('/v1/auth/me').reply(HttpStatus.OK, USER);
    renderAuthMenu(1);

    await user.click(
      await screen.findByRole('button', {
        name: 'Account menu, signed in as mara, 1 pending invite',
      }),
    );

    await expect(
      screen.findByRole('menuitem', {
        name: 'Campaigns (1 pending invite)',
      }),
    ).resolves.toHaveAttribute('href', '/account/campaigns');
  });

  it('opens sign-in options when anonymous', async () => {
    const user = userEvent.setup();
    renderAuthMenu();

    await user.click(screen.getByRole('button', { name: 'Account menu' }));

    await expect(
      screen.findByRole('menuitem', { name: 'Log in' }),
    ).resolves.toBeInTheDocument();
    expect(
      screen.getByRole('menuitem', { name: 'Sign up' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Log out' }),
    ).not.toBeInTheDocument();
  });

  it('shows account actions when authenticated', async () => {
    const user = userEvent.setup();
    document.cookie = 'dm_csrf=token';
    mock.onGet('/v1/auth/me').reply(HttpStatus.OK, USER);
    renderAuthMenu();

    await user.click(
      await screen.findByRole('button', { name: /signed in as mara/iu }),
    );

    await expect(
      screen.findByRole('menuitem', { name: 'Account' }),
    ).resolves.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Campaigns' })).toHaveAttribute(
      'href',
      '/account/campaigns',
    );
    expect(
      screen.getByRole('menuitem', { name: 'Log out' }),
    ).toBeInTheDocument();
  });

  it('logs out from the menu', async () => {
    const user = userEvent.setup();
    document.cookie = 'dm_csrf=token';
    mock.onGet('/v1/auth/me').reply(HttpStatus.OK, USER);
    mock.onPost('/v1/auth/logout').reply(HttpStatus.NO_CONTENT);
    renderAuthMenu();

    await user.click(
      await screen.findByRole('button', { name: /signed in as mara/iu }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Log out' }));

    await waitFor(() => {
      expect(
        mock.history.post.some((request) => request.url === '/v1/auth/logout'),
      ).toBe(true);
    });

    // The trigger flips back to the anonymous label without a /me refetch.
    await expect(
      screen.findByRole('button', { name: 'Account menu' }),
    ).resolves.toBeInTheDocument();
  });
});
