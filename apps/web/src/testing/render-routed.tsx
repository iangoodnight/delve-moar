import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { AppProvider } from '@/app/provider';

import { createTestQueryClient } from './setup';

interface RenderRoutedOptions {
  // stand-ins for the pages the ui can navigate to, keyed by route pattern
  readonly destinations?: Readonly<Record<string, ReactNode>>;
  // where the ui mounts, and the route pattern that matches it
  readonly path?: string;
  readonly route?: string;
}

// renders ui under the app's providers and a router, so a test can assert a
// navigation by the destination it lands on. the inner client is retry-free,
// so error states render without waiting out the app's retry.
export function renderRouted(
  ui: ReactElement,
  {
    destinations = {},
    path = '/under-test',
    route = path,
  }: RenderRoutedOptions = {},
) {
  const queryClient = createTestQueryClient();
  const utilities = render(
    <AppProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route element={ui} path={route} />
            {Object.entries(destinations).map(([pattern, element]) => (
              <Route key={pattern} element={element} path={pattern} />
            ))}
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AppProvider>,
  );
  return { ...utilities, queryClient };
}
