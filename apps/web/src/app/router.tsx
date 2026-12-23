import type { QueryClient as QueryClientType } from '@tanstack/react-query';
import { useQueryClient } from '@tanstack/react-query';
import type { ComponentType, ReactElement } from 'react';
import { useMemo } from 'react';
import type { ActionFunction, LoaderFunction } from 'react-router-dom';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';

import { paths } from '@/config/paths';

import AppRoot, { ErrorBoundary } from './routes/root';

interface RouteModule {
  readonly clientAction?: (queryClient: QueryClientType) => ActionFunction;
  readonly clientLoader?: (queryClient: QueryClientType) => LoaderFunction;
  readonly default: ComponentType;
  readonly ErrorBoundary?: ComponentType;
  readonly HydrateFallback?: ComponentType;
}

function createAppRouter(queryClient: QueryClientType) {
  const load = lazyRoute(queryClient);
  return createBrowserRouter([
    {
      children: [
        {
          HydrateFallback: DefaultHydrateFallback,
          lazy: load(async () => await import('./routes/home-page')),
          path: paths.home.path,
        },
        {
          HydrateFallback: DefaultHydrateFallback,
          lazy: load(async () => await import('./routes/items/items')),
          path: paths.items.path,
        },
        {
          HydrateFallback: DefaultHydrateFallback,
          lazy: load(async () => await import('./routes/items/item-detail')),
          path: paths.itemDetail.path,
        },
        {
          HydrateFallback: DefaultHydrateFallback,
          lazy: load(async () => await import('./routes/monsters/monsters')),
          path: paths.monsters.path,
        },
        {
          HydrateFallback: DefaultHydrateFallback,
          lazy: load(
            async () => await import('./routes/monsters/monster-detail'),
          ),
          path: paths.monsterDetail.path,
        },
        {
          HydrateFallback: DefaultHydrateFallback,
          lazy: load(async () => await import('./routes/spells/spells')),
          path: paths.spells.path,
        },
        {
          HydrateFallback: DefaultHydrateFallback,
          lazy: load(async () => await import('./routes/spells/spell-detail')),
          path: paths.spellDetail.path,
        },
        {
          // Shared centered-card shell for the auth pages.
          children: [
            {
              HydrateFallback: DefaultHydrateFallback,
              lazy: load(async () => await import('./routes/auth/login')),
              path: paths.login.path,
            },
            {
              HydrateFallback: DefaultHydrateFallback,
              lazy: load(async () => await import('./routes/auth/signup')),
              path: paths.signup.path,
            },
            {
              HydrateFallback: DefaultHydrateFallback,
              lazy: load(
                async () => await import('./routes/auth/forgot-password'),
              ),
              path: paths.forgotPassword.path,
            },
            {
              HydrateFallback: DefaultHydrateFallback,
              lazy: load(
                async () => await import('./routes/auth/reset-password'),
              ),
              path: paths.resetPassword.path,
            },
            {
              HydrateFallback: DefaultHydrateFallback,
              lazy: load(
                async () => await import('./routes/auth/verify-email'),
              ),
              path: paths.verifyEmail.path,
            },
            {
              HydrateFallback: DefaultHydrateFallback,
              lazy: load(
                async () => await import('./routes/auth/confirm-email-change'),
              ),
              path: paths.confirmEmailChange.path,
            },
          ],
          HydrateFallback: DefaultHydrateFallback,
          lazy: load(async () => await import('./routes/auth/auth-layout')),
        },
        {
          // Account hub: protected section with a persistent side nav.
          children: [
            {
              HydrateFallback: DefaultHydrateFallback,
              lazy: load(async () => await import('./routes/account/profile')),
              path: paths.account.path,
            },
            {
              HydrateFallback: DefaultHydrateFallback,
              lazy: load(async () => await import('./routes/account/books')),
              path: paths.accountBooks.path,
            },
            {
              HydrateFallback: DefaultHydrateFallback,
              lazy: load(
                async () => await import('./routes/account/book-detail'),
              ),
              path: paths.accountBookDetail.path,
            },
            {
              HydrateFallback: DefaultHydrateFallback,
              lazy: load(
                async () => await import('./routes/account/campaigns'),
              ),
              path: paths.accountCampaigns.path,
            },
            {
              HydrateFallback: DefaultHydrateFallback,
              lazy: load(
                async () => await import('./routes/account/campaign-detail'),
              ),
              path: paths.accountCampaignDetail.path,
            },
          ],
          HydrateFallback: DefaultHydrateFallback,
          lazy: load(
            async () => await import('./routes/account/account-layout'),
          ),
        },
        {
          HydrateFallback: DefaultHydrateFallback,
          lazy: load(async () => await import('./routes/not-found')),
          path: '*',
        },
      ],
      Component: AppRoot,
      ErrorBoundary,
      HydrateFallback: DefaultHydrateFallback,
    },
  ]);
}

function DefaultHydrateFallback() {
  return <h1>Loading...</h1>;
}

// a route's lazy loader: it imports the module, then hands react router the
// route object it expects, with the loaders bound to the query client
function lazyRoute(queryClient: QueryClientType) {
  return (load: () => Promise<RouteModule>) => async () => {
    const {
      clientAction,
      clientLoader,
      default: component,
      HydrateFallback: hydrateFallback,
      ...rest
    } = await load();
    return {
      ...rest,
      ...(clientLoader && { loader: clientLoader(queryClient) }),
      ...(clientAction && { action: clientAction(queryClient) }),
      ...(hydrateFallback && { HydrateFallback: hydrateFallback }),
      Component: component,
    };
  };
}

export const AppRouter = (): ReactElement => {
  const queryClient = useQueryClient();
  const router = useMemo(() => createAppRouter(queryClient), [queryClient]);
  return <RouterProvider router={router} />;
};
