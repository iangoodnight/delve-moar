import type { components } from '@delve-moar/api-types';
import type { QueryClient } from '@tanstack/react-query';
import { queryOptions, useQuery } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';

import { BOOKS_QUERY_KEY } from './get-books';

export type Book = components['schemas']['BookDetail'];

interface UseBookOptions {
  bookId: string;
  queryConfig?: QueryConfig<typeof getBookQueryOptions>;
}

export function getBookQueryOptions(bookId: string) {
  return queryOptions({
    queryFn: () => getBook(bookId),
    queryKey: [...BOOKS_QUERY_KEY, 'detail', bookId] as const,
  });
}

export function prefetchBook(queryClient: QueryClient, bookId: string): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  void queryClient.prefetchQuery(getBookQueryOptions(bookId));
}

export function useBook({ bookId, queryConfig }: UseBookOptions) {
  return useQuery({
    ...getBookQueryOptions(bookId),
    ...queryConfig,
  });
}

function getBook(bookId: string): Promise<Book> {
  return apiClient.get<Book>(`/v1/books/${bookId}`);
}
