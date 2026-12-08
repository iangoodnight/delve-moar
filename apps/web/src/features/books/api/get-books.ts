import type { components } from '@delve-moar/api-types';
import { type QueryClient, queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

export type BookSummary = components['schemas']['BookSummary'];
export type BookListResponse =
  components['schemas']['PaginatedResultset_BookSummary_'];

// Root key for every books query, so mutations can invalidate broadly.
export const BOOKS_QUERY_KEY = ['books'] as const;

// your own books and the ones shared with you are few; one generous page
// beats wiring infinite scroll
const LIST_LIMIT = 100;

function getOwnedBooks(): Promise<BookListResponse> {
  return apiClient.get<BookListResponse>('/v1/books', {
    params: { scope: 'owned', order_by: 'name:asc', limit: LIST_LIMIT },
  });
}

function getSharedBooks(): Promise<BookListResponse> {
  return apiClient.get<BookListResponse>('/v1/books', {
    params: { scope: 'shared', order_by: 'name:asc', limit: LIST_LIMIT },
  });
}

export function getOwnedBooksQueryOptions() {
  return queryOptions({
    queryKey: [...BOOKS_QUERY_KEY, 'list', 'owned'] as const,
    queryFn: getOwnedBooks,
  });
}

export function getSharedBooksQueryOptions() {
  return queryOptions({
    queryKey: [...BOOKS_QUERY_KEY, 'list', 'shared'] as const,
    queryFn: getSharedBooks,
    // other people change this list (a DM sharing a book, or removing you
    // from the campaign), so look again every time it's shown
    staleTime: 0,
  });
}

// owner-scoped; an anonymous hover just no-ops on the 401
export function prefetchOwnedBooks(queryClient: QueryClient): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  void queryClient.prefetchQuery(getOwnedBooksQueryOptions());
}
