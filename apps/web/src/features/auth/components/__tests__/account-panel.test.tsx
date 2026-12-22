import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';
import { renderWithProvider } from '@/testing/setup';

import { AccountPanel } from '../account-panel';

const mock = new MockAdapter(apiClient);

function makeUser(
  overrides: Partial<{
    emailVerified: boolean;
    pendingEmail: string | null;
    preferredEdition: '2014' | '2024' | null;
  }> = {},
) {
  return {
    createdAt: '2026-01-01T00:00:00Z',
    email: 'mara@example.com',
    emailVerified: overrides.emailVerified ?? true,
    id: '11111111-1111-1111-1111-111111111111',
    pendingEmail: overrides.pendingEmail ?? null,
    preferences: { preferredEdition: overrides.preferredEdition ?? null },
    username: 'mara',
  };
}

function renderAccountPanel(user = makeUser()) {
  document.cookie = 'dm_csrf=token';
  mock.onGet('/v1/auth/me').reply(HttpStatus.OK, user);
  return renderWithProvider(
    <MemoryRouter>
      <AccountPanel />
    </MemoryRouter>,
  );
}

describe('AccountPanel', () => {
  afterEach(() => {
    mock.reset();
    document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('shows the profile heading, username, email, and verified badge', async () => {
    renderAccountPanel();

    await expect(
      screen.findByRole('heading', { level: 1, name: 'My Profile' }),
    ).resolves.toBeInTheDocument();
    expect(screen.getByText('mara')).toBeInTheDocument();
    expect(screen.getByText('mara@example.com')).toBeInTheDocument();
    // "Verified" is both the row label and the status badge.
    const labelAndBadge = 2;
    expect(screen.getAllByText('Verified')).toHaveLength(labelAndBadge);
  });

  it('offers change password and change email controls under Administration', async () => {
    renderAccountPanel();
    await screen.findByText('mara');

    expect(
      screen.getByRole('heading', { name: 'Administration' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Change password' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Change email' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Export my data' }),
    ).toBeInTheDocument();
  });

  it('shows the pending email change when one is outstanding', async () => {
    renderAccountPanel(makeUser({ pendingEmail: 'new@example.com' }));

    await expect(
      screen.findByText(/pending change to new@example\.com/iu),
    ).resolves.toBeInTheDocument();
  });

  it('shows an Unverified badge and resend button for an unverified email', async () => {
    const user = userEvent.setup();
    mock.onPost('/v1/auth/resend-verification').reply(HttpStatus.NO_CONTENT);
    renderAccountPanel(makeUser({ emailVerified: false }));

    await expect(screen.findByText('Unverified')).resolves.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Resend verification email' }),
    );

    await waitFor(() => {
      expect(
        mock.history.post.some(
          (request) => request.url === '/v1/auth/resend-verification',
        ),
      ).toBe(true);
    });
  });

  it('hides resend for a verified email', async () => {
    renderAccountPanel();
    await screen.findByText('mara');

    expect(
      screen.queryByRole('button', { name: /resend/iu }),
    ).not.toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = renderAccountPanel();
    await screen.findByText('mara');

    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});

describe('AccountPanel — preferences', () => {
  afterEach(() => {
    mock.reset();
    localStorage.clear();
    document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('shows the saved default edition', async () => {
    renderAccountPanel(makeUser({ preferredEdition: '2024' }));
    await screen.findByText('mara');

    expect(
      screen.getByRole('heading', { name: 'Preferences' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '2024' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('shows the edition the lists open on before one is saved', async () => {
    localStorage.setItem('delve-moar:edition', JSON.stringify('2024'));
    renderAccountPanel();
    await screen.findByText('mara');

    expect(screen.getByRole('radio', { name: '2024' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('saves a new default edition to the account', async () => {
    const user = userEvent.setup();
    mock
      .onPatch('/v1/account/preferences')
      .reply(HttpStatus.OK, { preferredEdition: '2024' });
    renderAccountPanel();
    await screen.findByText('mara');

    await user.click(screen.getByRole('radio', { name: '2024' }));

    await waitFor(() => {
      expect(mock.history.patch).toHaveLength(1);
    });
    expect(JSON.parse(mock.history.patch[0]?.data as string)).toStrictEqual({
      preferredEdition: '2024',
    });
    expect(mock.history.patch[0]?.headers?.['Content-Type']).toBe(
      'application/merge-patch+json',
    );
    expect(screen.getByRole('radio', { name: '2024' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});
