import type { components } from '@delvemoar/api-types';
import type { QueryClient } from '@tanstack/react-query';
import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';
import type { QueryOptionsOf } from '@/lib/react-query';

export type BookListResponse =
  components['schemas']['PaginatedResultset_BookSummary_'];
export type BookSummary = components['schemas']['BookSummary'];

// Root key for every books query, so mutations can invalidate broadly.
export const BOOKS_QUERY_KEY = ['books'] as const;

// your own books and the ones shared with you are few; one generous page
// beats wiring infinite scroll
const LIST_LIMIT = 100;

export function getOwnedBooksQueryOptions(): QueryOptionsOf<
  BookListResponse,
  readonly [...typeof BOOKS_QUERY_KEY, 'list', 'owned']
> {
  return queryOptions({
    queryFn: getOwnedBooks,
    queryKey: [...BOOKS_QUERY_KEY, 'list', 'owned'] as const,
  });
}

export function getSharedBooksQueryOptions(): QueryOptionsOf<
  BookListResponse,
  readonly [...typeof BOOKS_QUERY_KEY, 'list', 'shared']
> {
  return queryOptions({
    queryFn: getSharedBooks,
    queryKey: [...BOOKS_QUERY_KEY, 'list', 'shared'] as const,
    // other people change this list (a DM sharing a book, or removing you
    // from the campaign), so look again every time it's shown
    staleTime: 0,
  });
}

// owner-scoped; an anonymous hover just no-ops on the 401
export function prefetchOwnedBooks(queryClient: QueryClient): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  queryClient.prefetchQuery(getOwnedBooksQueryOptions());
}

async function getOwnedBooks(): Promise<BookListResponse> {
  return await apiClient.get<BookListResponse>('/v1/books', {
    params: { limit: LIST_LIMIT, order_by: 'name:asc', scope: 'owned' },
  });
}

async function getSharedBooks(): Promise<BookListResponse> {
  return await apiClient.get<BookListResponse>('/v1/books', {
    params: { limit: LIST_LIMIT, order_by: 'name:asc', scope: 'shared' },
  });
}
