import type { Decorator } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';

// Campaign components read queries and mount mutation hooks. Seeding a fresh
// client's cache (and never treating it as stale) keeps stories off the
// network. The preview already supplies Theme and a MemoryRouter.
export function withSeededQueries(
  seed?: (queryClient: QueryClient) => void,
): Decorator {
  return function WithSeededQueries(Story) {
    const [queryClient] = useState(() => {
      const client = new QueryClient({
        defaultOptions: {
          mutations: { retry: false },
          queries: { retry: false, staleTime: Infinity },
        },
      });
      seed?.(client);
      return client;
    });
    return (
      <QueryClientProvider client={queryClient}>
        <Story />
      </QueryClientProvider>
    );
  };
}
