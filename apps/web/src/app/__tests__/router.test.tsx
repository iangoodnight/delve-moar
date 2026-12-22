import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AppProvider } from '../provider';
import { AppRouter } from '../router';

// Routes are lazy-loaded, so assertions use async findByRole to wait for
// the dynamic import to resolve and the component to mount.
describe('AppRouter', () => {
  it('renders the home page at /', async () => {
    history.pushState({}, '', '/');
    render(
      <AppProvider>
        <AppRouter />
      </AppProvider>,
    );
    // Brand mark is a link to "/", not an h1 (h1 is reserved for page topic).
    await expect(
      screen.findByRole('link', { name: /delvemoar.*home/iu }),
    ).resolves.toBeInTheDocument();
  });

  it('renders the not-found page for an unknown path', async () => {
    history.pushState({}, '', '/this/does/not/exist');
    render(
      <AppProvider>
        <AppRouter />
      </AppProvider>,
    );
    await expect(
      screen.findByRole('heading', { level: 1, name: /not found/iu }),
    ).resolves.toBeInTheDocument();
  });

  it.each([
    ['/login', /log in/iu],
    ['/signup', /create account/iu],
    ['/forgot-password', /reset password/iu],
    ['/reset-password', /invalid reset link/iu],
    ['/verify-email', /invalid verification link/iu],
  ])('renders the auth page at %s', async (path, heading) => {
    history.pushState({}, '', path);
    render(
      <AppProvider>
        <AppRouter />
      </AppProvider>,
    );
    await expect(
      screen.findByRole('heading', { level: 1, name: heading }),
    ).resolves.toBeInTheDocument();
  });

  it('redirects an anonymous visitor from /account to login', async () => {
    history.pushState({}, '', '/account');
    render(
      <AppProvider>
        <AppRouter />
      </AppProvider>,
    );
    // ProtectedRoute sends an unauthenticated visitor to the login page.
    await expect(
      screen.findByRole('heading', { level: 1, name: /log in/iu }),
    ).resolves.toBeInTheDocument();
  });
});
