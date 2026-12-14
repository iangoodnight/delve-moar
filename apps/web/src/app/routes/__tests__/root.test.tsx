import { screen } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { apiClient } from '@/lib/api-client';
import type * as PreloadErrors from '@/lib/preload-errors';
import {
  claimReload,
  reloadPage,
  trackPreloadErrors,
} from '@/lib/preload-errors';
import { renderWithProvider } from '@/testing/setup';

import AppRoot, { ErrorBoundary } from '../root';

vi.mock('@/lib/preload-errors', async () => {
  const actual = await vi.importActual<typeof PreloadErrors>(
    '@/lib/preload-errors',
  );
  return { ...actual, reloadPage: vi.fn() };
});

const mock = new MockAdapter(apiClient);

const USER = {
  id: '11111111-1111-1111-1111-111111111111',
  username: 'mara',
  email: 'mara@example.com',
  emailVerified: true,
  preferences: { preferredEdition: null },
  createdAt: '2026-01-01T00:00:00Z',
};

const INVITE = {
  id: '88888888-8888-8888-8888-888888888888',
  campaignId: '33333333-3333-3333-3333-333333333333',
  campaignName: 'Heroes of the Sunken Road',
  owner: { username: 'theo' },
  createdAt: '2026-07-03T12:00:00Z',
  expiresAt: '2026-07-17T12:00:00Z',
};

function renderRoot() {
  const router = createMemoryRouter([
    {
      path: '/',
      Component: AppRoot,
      children: [{ index: true, element: <p>Page contents</p> }],
    },
  ]);
  return renderWithProvider(<RouterProvider router={router} />);
}

afterEach(() => {
  mock.reset();
  document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

describe('AppRoot', () => {
  it('counts the invites waiting on a signed-in reader in the account menu', async () => {
    document.cookie = 'dm_csrf=token';
    mock.onGet('/v1/auth/me').reply(200, USER);
    mock.onGet('/v1/campaign-invites').reply(200, [INVITE]);
    renderRoot();

    expect(
      await screen.findByRole('button', {
        name: 'Account menu, signed in as mara, 1 pending invite',
      }),
    ).toBeInTheDocument();
  });

  it('asks for no invites while no one is signed in', async () => {
    renderRoot();

    expect(await screen.findByText('Page contents')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Account menu' }),
    ).toBeInTheDocument();
    expect(mock.history.get.map(({ url }) => url)).not.toContain(
      '/v1/campaign-invites',
    );
  });
});

// the app's router shows one while a lazy route first loads
function HydrateFallback() {
  return <p>Loading...</p>;
}

// a route whose chunk fails to load; vite's preload helper fires the event,
// then throws the same error
function renderFailingRoute({ fromVite }: { fromVite: boolean }) {
  const error = new Error('Failed to fetch dynamically imported module');
  const router = createMemoryRouter(
    [
      {
        path: '/',
        Component: AppRoot,
        HydrateFallback,
        ErrorBoundary,
        children: [
          {
            path: 'monsters',
            lazy: () => {
              if (fromVite) {
                window.dispatchEvent(
                  Object.assign(
                    new Event('vite:preloadError', { cancelable: true }),
                    { payload: error },
                  ),
                );
              }
              return Promise.reject(error);
            },
          },
        ],
      },
    ],
    { initialEntries: ['/monsters'] },
  );
  return renderWithProvider(<RouterProvider router={router} />);
}

describe('ErrorBoundary', () => {
  beforeAll(() => {
    trackPreloadErrors();
  });

  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(reloadPage).mockClear();
  });

  it('reloads once when a chunk a newer deploy replaced fails to load', async () => {
    renderFailingRoute({ fromVite: true });

    expect(
      await screen.findByRole('heading', { name: 'Something went wrong.' }),
    ).toBeInTheDocument();
    expect(reloadPage).toHaveBeenCalledOnce();
  });

  it('stays on the error page when it reloaded moments ago', async () => {
    claimReload();
    renderFailingRoute({ fromVite: true });

    expect(
      await screen.findByRole('heading', { name: 'Something went wrong.' }),
    ).toBeInTheDocument();
    expect(reloadPage).not.toHaveBeenCalled();
  });

  it('does not reload for other errors', async () => {
    renderFailingRoute({ fromVite: false });

    expect(
      await screen.findByRole('heading', { name: 'Something went wrong.' }),
    ).toBeInTheDocument();
    expect(reloadPage).not.toHaveBeenCalled();
  });
});
