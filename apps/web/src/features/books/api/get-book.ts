import type { components } from '@delvemoar/api-types';
import type { QueryClient, UseQueryResult } from '@tanstack/react-query';
import { queryOptions, useQuery } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';
import type { QueryConfig, QueryOptionsOf } from '@/lib/react-query';

import { BOOKS_QUERY_KEY } from './get-books';

export type Book = components['schemas']['BookDetail'];

interface UseBookOptions {
  readonly bookId: string;
  readonly queryConfig?: QueryConfig<typeof getBookQueryOptions>;
}

export function getBookQueryOptions(
  bookId: string,
): QueryOptionsOf<
  Book,
  readonly [...typeof BOOKS_QUERY_KEY, 'detail', string]
> {
  return queryOptions({
    queryFn: async () => await getBook(bookId),
    queryKey: [...BOOKS_QUERY_KEY, 'detail', bookId] as const,
  });
}

export function prefetchBook(queryClient: QueryClient, bookId: string): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  queryClient.prefetchQuery(getBookQueryOptions(bookId));
}

export function useBook({
  bookId,
  queryConfig,
}: UseBookOptions): UseQueryResult<Book> {
  return useQuery({
    ...getBookQueryOptions(bookId),
    ...queryConfig,
  });
}

async function getBook(bookId: string): Promise<Book> {
  return await apiClient.get<Book>(`/v1/books/${bookId}`);
}
