import '@radix-ui/themes/styles.css';
import '@/styles/typography.css';

import { useTheme } from '@goodnight-dev/react-hooks';
import { Theme, ThemePanel } from '@radix-ui/themes';
import {
  MutationCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import type { ReactElement, ReactNode } from 'react';
import { Suspense, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { HelmetProvider } from 'react-helmet-async';

import { AppToaster } from '@/components/ui/toaster';
import { AuthProvider } from '@/lib/auth';
import { captureError } from '@/lib/monitoring';
import { PrefetchRegistryProvider } from '@/lib/prefetch';
import { mutationCacheConfig, queryConfig } from '@/lib/react-query';

import { navPrefetch } from './prefetch';

interface AppProviderProps {
  readonly children: Readonly<ReactNode>;
}

export function AppProvider({
  children,
}: Readonly<AppProviderProps>): ReactElement {
  // follow the system light/dark setting for now; an account preference
  // will override it later (#508).
  const { theme } = useTheme();
  const [queryClient] = useState(() => {
    return new QueryClient({
      defaultOptions: queryConfig,
      mutationCache: new MutationCache(mutationCacheConfig),
    });
  });

  return (
    <Suspense
      fallback={
        <main>
          <h1>Loading...</h1>
        </main>
      }
    >
      <ErrorBoundary
        fallback={<div>Something went wrong.</div>}
        onError={captureError}
      >
        <HelmetProvider>
          <QueryClientProvider client={queryClient}>
            {import.meta.env.DEV && <ReactQueryDevtools />}
            <Theme appearance={theme ?? 'inherit'}>
              {import.meta.env.DEV && <ThemePanel defaultOpen={false} />}
              <AuthProvider>
                <PrefetchRegistryProvider registry={navPrefetch}>
                  {children}
                </PrefetchRegistryProvider>
              </AuthProvider>
              <AppToaster />
            </Theme>
          </QueryClientProvider>
        </HelmetProvider>
      </ErrorBoundary>
    </Suspense>
  );
}
