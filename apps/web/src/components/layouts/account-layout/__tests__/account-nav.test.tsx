import { screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { renderWithProvider } from '@/testing/setup';

import { NavCountsContext } from '../../nav-counts';
import { AccountNav } from '../account-nav';

function renderNav(path = '/account', pendingInvites = 0) {
  return renderWithProvider(
    <NavCountsContext value={{ pendingInvites }}>
      <MemoryRouter initialEntries={[path]}>
        <AccountNav />
      </MemoryRouter>
    </NavCountsContext>,
  );
}

describe('AccountNav', () => {
  it('counts the invites waiting on the reader on Campaigns', () => {
    const pendingInvites = 2;
    renderNav('/account', pendingInvites);

    expect(
      screen.getByRole('link', { name: 'Campaigns (2 pending invites)' }),
    ).toHaveAttribute('href', '/account/campaigns');
  });

  it('marks nothing on Campaigns when no invites are waiting', () => {
    renderNav();

    expect(screen.getByRole('link', { name: 'Campaigns' })).toBeInTheDocument();
  });

  it('has no accessibility violations with a count', async () => {
    const { container } = renderNav('/account', 1);
    await expect(axe(container)).resolves.toHaveNoViolations();
  });

  it('links to the account, books, and campaigns sections', () => {
    renderNav();

    expect(screen.getByRole('link', { name: /account/iu })).toHaveAttribute(
      'href',
      '/account',
    );
    expect(screen.getByRole('link', { name: /my books/iu })).toHaveAttribute(
      'href',
      '/account/books',
    );
    expect(screen.getByRole('link', { name: /campaigns/iu })).toHaveAttribute(
      'href',
      '/account/campaigns',
    );
  });

  it('keeps Campaigns active on a campaign page', () => {
    renderNav('/account/campaigns/22222222-2222-2222-2222-222222222222');

    expect(screen.getByRole('link', { name: /campaigns/iu })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('marks the active section with aria-current', () => {
    renderNav('/account/books');

    expect(screen.getByRole('link', { name: /my books/iu })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: /account/iu })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('has no accessibility violations', async () => {
    const { container } = renderNav();
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
