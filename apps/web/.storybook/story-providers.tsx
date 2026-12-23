import {
  MutationCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
import { useState } from 'react';

import { AuthProvider } from '@/lib/auth';
import { mutationCacheConfig, queryConfig } from '@/lib/react-query';

interface StoryProvidersProps {
  readonly children: ReactNode;
}

export function StoryProviders({
  children,
}: Readonly<StoryProvidersProps>): ReactElement {
  const [queryClient] = useState(createStoryQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}

// the app's query setup, fresh for each story and without retries, so an
// error state shows at once
function createStoryQueryClient() {
  return new QueryClient({
    defaultOptions: {
      mutations: { retry: false },
      queries: { ...queryConfig.queries, retry: false },
    },
    mutationCache: new MutationCache(mutationCacheConfig),
  });
}
