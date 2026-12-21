import type { BookSummary } from '@/features/books/api';

export const DEMO_BOOK: BookSummary = {
  createdAt: '2026-01-01T00:00:00Z',
  description: 'Stat blocks and items for the Barovia arc.',
  id: '11111111-1111-1111-1111-111111111111',
  isPublic: false,
  isSystem: false,
  name: 'Curse of Strahd prep',
  owner: { username: 'mara' },
  role: 'owner',
  slug: null,
  updatedAt: '2026-06-27T00:00:00Z',
};

// a book theo shares with mara through the campaign she plays in
export const DEMO_SHARED_BOOK: BookSummary = {
  createdAt: '2026-02-01T00:00:00Z',
  description: 'Jungle hazards, dinosaurs, and what to do about the rot.',
  id: '77777777-7777-7777-7777-777777777777',
  isPublic: false,
  isSystem: false,
  name: 'Chult survival guide',
  owner: { username: 'theo' },
  role: 'reader',
  slug: null,
  updatedAt: '2026-07-10T00:00:00Z',
};
