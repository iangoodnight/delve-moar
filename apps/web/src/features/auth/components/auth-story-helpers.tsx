import type { Decorator } from '@storybook/react-vite';
import {
  MutationCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { useState } from 'react';

import { AppToaster } from '@/components/ui/toaster';
import { apiClient } from '@/lib/api-client';
import { AuthProvider } from '@/lib/auth';
import { notify } from '@/lib/notifications';
import { mutationCacheConfig } from '@/lib/react-query';

// not built on apiClient: a MockAdapter takes over the client it wraps, and
// story files load in any order. each auth meta's resetAuthStory routes it here
export const authMock = new MockAdapter(axios.create());

// A reply that never settles, used to park a mutation in its pending state so
// the submitting/loading styling stays on screen.
export function pendingForever(): Promise<never> {
  return new Promise(() => undefined);
}

// story files share module state: point apiClient at this mock, and clear the
// toasts sonner would otherwise replay into the next story's toaster
export function resetAuthStory(): () => void {
  authMock.reset();
  apiClient.defaults.adapter = authMock.adapter();
  notify.dismiss();
  return () => {
    authMock.reset();
    notify.dismiss();
  };
}

// query + auth providers and the app's error toasts (the preview supplies
// Theme and a MemoryRouter). a function expression, not an arrow, for the
// module-level no-arrow-const lint rule
export const withAuthProviders: Decorator = function WithAuthProviders(Story) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          mutations: { retry: false },
          queries: { retry: false },
        },
        mutationCache: new MutationCache(mutationCacheConfig),
      }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Story />
      </AuthProvider>
      <AppToaster />
    </QueryClientProvider>
  );
};
