import type { Decorator } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { useState } from 'react';

import { apiClient } from '@/lib/api-client';
import { AuthProvider } from '@/lib/auth';

function createStoryQueryClient() {
  return new QueryClient({
    defaultOptions: {
      mutations: { retry: false },
      queries: { retry: false },
    },
  });
}

// Book components mount mutation hooks (create/update/delete) that need a
// QueryClient. The preview already supplies Theme and a MemoryRouter. A
// function expression (not an arrow) keeps the no-arrow-const lint rule happy.
export const withQueryClient: Decorator = function WithQueryClient(Story) {
  const [queryClient] = useState(createStoryQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <Story />
    </QueryClientProvider>
  );
};

// Adds the auth + query providers the AddToBookControl needs (it reads auth
// status and fetches owned books). The preview already supplies MemoryRouter.
export const withAuthProviders: Decorator = function WithAuthProviders(Story) {
  const [queryClient] = useState(createStoryQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Story />
      </AuthProvider>
    </QueryClientProvider>
  );
};

// not built on apiClient: a MockAdapter takes over the client it wraps, and
// story files load in any order. a meta's mockBooksApi routes it here
export const booksApiMock = new MockAdapter(axios.create());

export function mockBooksApi(): () => void {
  booksApiMock.reset();
  apiClient.defaults.adapter = booksApiMock.adapter();
  return () => {
    booksApiMock.reset();
  };
}
