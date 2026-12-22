import '@testing-library/jest-dom/vitest';
import 'vitest-axe/extend-expect';
import './jsdom-stubs';

import { QueryClient } from '@tanstack/react-query';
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

export function renderWithProvider(ui: React.ReactElement) {
  return render(ui, { wrapper: AppProvider });
}
