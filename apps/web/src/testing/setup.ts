import '@testing-library/jest-dom/vitest';
import 'vitest-axe/extend-expect';
import './jsdom-stubs';

import { QueryClient } from '@tanstack/react-query';
import type { RenderResult } from '@testing-library/react';
import { render } from '@testing-library/react';
import { beforeEach, expect } from 'vitest';
import * as axeMatchers from 'vitest-axe/matchers';

import { AppProvider } from '@/app/provider';
import { notify } from '@/lib/notifications';

expect.extend(axeMatchers);

// sonner keeps open toasts in module state and replays them into the next
// Toaster to mount, from a timer outside act. start every test with none
beforeEach(() => {
  notify.dismiss();
});

// retry-free client for tests that need one in context without AppProvider
export function createTestQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

export function renderWithProvider(ui: React.ReactElement): RenderResult {
  return render(ui, { wrapper: AppProvider });
}

// a query's queryFn, which queryOptions types as possibly absent, so a test
// can call it as the query client would
export function requireQueryFunction<T>(queryFunction: T | undefined): T {
  if (queryFunction === undefined) {
    throw new Error('queryFn must be defined');
  }
  return queryFunction;
}

// the JSON body of a request the mock adapter saw, so a test can check what
// the code sent
export function sentJson(
  request: Readonly<{ data?: unknown }> | undefined,
): unknown {
  const data = request?.data;
  if (typeof data !== 'string') {
    throw new TypeError('expected a request with a JSON body');
  }
  return JSON.parse(data);
}
