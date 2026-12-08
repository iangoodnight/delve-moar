import type { Decorator } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { useState } from 'react';

import { apiClient } from '@/lib/api-client';
import { AuthProvider } from '@/lib/auth';

import type { BookSummary } from '../api/get-books';

function createStoryQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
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

export const DEMO_USER = {
  id: '99999999-9999-9999-9999-999999999999',
  username: 'mara',
  email: 'mara@example.com',
  emailVerified: true,
  preferences: { preferredEdition: null },
  createdAt: '2026-01-01T00:00:00Z',
};

export const DEMO_BOOK: BookSummary = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Curse of Strahd prep',
  slug: null,
  description: 'Stat blocks and items for the Barovia arc.',
  isPublic: false,
  isSystem: false,
  owner: { username: 'mara' },
  role: 'owner',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-06-27T00:00:00Z',
};

// a book theo shares with mara through the campaign she plays in
export const DEMO_SHARED_BOOK: BookSummary = {
  id: '77777777-7777-7777-7777-777777777777',
  name: 'Chult survival guide',
  slug: null,
  description: 'Jungle hazards, dinosaurs, and what to do about the rot.',
  isPublic: false,
  isSystem: false,
  owner: { username: 'theo' },
  role: 'reader',
  createdAt: '2026-02-01T00:00:00Z',
  updatedAt: '2026-07-10T00:00:00Z',
};
