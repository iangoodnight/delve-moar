import { HttpStatus } from '@goodnight-dev/http';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient } from '@/lib/api-client';
import { renderWithProvider } from '@/testing/setup';

import { NavCountsContext } from '../../nav-counts';
import { MobileMenu } from '../mobile-menu';

const mock = new MockAdapter(apiClient);

const USER = {
  createdAt: '2026-01-01T00:00:00Z',
  email: 'mara@example.com',
  emailVerified: true,
  id: '11111111-1111-1111-1111-111111111111',
  preferences: { preferredEdition: null },
  username: 'mara',
};

function renderMobileMenu(pendingInvites = 0) {
  return renderWithProvider(
    <NavCountsContext value={{ pendingInvites }}>
      <MemoryRouter>
        <MobileMenu />
      </MemoryRouter>
    </NavCountsContext>,
  );
}

describe('MobileMenu', () => {
  afterEach(() => {
    mock.reset();
    document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('links to Campaigns and says how many invites are waiting there', async () => {
    const user = userEvent.setup();
    document.cookie = 'dm_csrf=token';
    mock.onGet('/v1/auth/me').reply(HttpStatus.OK, USER);
    const pendingInvites = 2;
    renderMobileMenu(pendingInvites);

    await user.click(
      await screen.findByRole('button', {
        name: 'Open menu, 2 pending invites',
      }),
    );

    await expect(
      screen.findByRole('link', {
        name: 'Campaigns (2 pending invites)',
      }),
    ).resolves.toHaveAttribute('href', '/account/campaigns');
  });

  it('opens a slideout with sign-in actions and the primary links', async () => {
    const user = userEvent.setup();
    renderMobileMenu();

    await user.click(screen.getByRole('button', { name: 'Open menu' }));

    await expect(
      screen.findByRole('link', { name: 'Log in' }),
    ).resolves.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign up' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Monsters' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Spells' })).toBeInTheDocument();
  });

  it('exposes an accessible name and description on the dialog', async () => {
    const user = userEvent.setup();
    renderMobileMenu();

    await user.click(screen.getByRole('button', { name: 'Open menu' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Site menu');
    expect(dialog).toHaveAccessibleDescription('Account and site navigation');
  });

  it('shows account actions when authenticated', async () => {
    const user = userEvent.setup();
    document.cookie = 'dm_csrf=token';
    mock.onGet('/v1/auth/me').reply(HttpStatus.OK, USER);
    renderMobileMenu();

    await user.click(screen.getByRole('button', { name: 'Open menu' }));

    await expect(
      screen.findByRole('link', { name: 'Account' }),
    ).resolves.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Campaigns' })).toHaveAttribute(
      'href',
      '/account/campaigns',
    );
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Log in' }),
    ).not.toBeInTheDocument();
  });
});
