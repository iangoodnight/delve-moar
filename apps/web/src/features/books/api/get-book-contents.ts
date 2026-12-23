import type { components } from '@delvemoar/api-types';
import { infiniteQueryOptions } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';
import type { InfiniteQueryOptionsOf } from '@/lib/react-query';

import { BOOKS_QUERY_KEY } from './get-books';

export interface BookContentFilters {
  readonly orderBy?: string | undefined;
  readonly search?: string | undefined;
}
export type BookItem = components['schemas']['ItemSummary'];
export type BookMonster = components['schemas']['MonsterSummary'];

export type BookSpell = components['schemas']['SpellSummary'];
// a book's items, monsters, or spells, filtered
type BookContentsKey<Kind extends string> = readonly [
  ...typeof BOOKS_QUERY_KEY,
  'contents',
  string,
  Kind,
  BookContentFilters,
];
type ItemPage = components['schemas']['PaginatedResultset_ItemSummary_'];
type MonsterPage = components['schemas']['PaginatedResultset_MonsterSummary_'];
type SpellPage = components['schemas']['PaginatedResultset_SpellSummary_'];

const LIMIT = 20;

export function getBookItemsInfiniteQueryOptions(
  bookId: string,
  filters: BookContentFilters,
): InfiniteQueryOptionsOf<ItemPage, BookContentsKey<'items'>> {
  return infiniteQueryOptions({
    initialPageParam: 0,
    queryFn: async ({ pageParam }) =>
      await apiClient.get<ItemPage>(`/v1/books/${bookId}/items`, {
        params: buildParams(filters, pageParam),
      }),
    queryKey: [
      ...BOOKS_QUERY_KEY,
      'contents',
      bookId,
      'items',
      filters,
    ] as const,
    getNextPageParam: (lastPage) => nextOffset(lastPage.metadata),
  });
}

export function getBookMonstersInfiniteQueryOptions(
  bookId: string,
  filters: BookContentFilters,
): InfiniteQueryOptionsOf<MonsterPage, BookContentsKey<'monsters'>> {
  return infiniteQueryOptions({
    initialPageParam: 0,
    queryFn: async ({ pageParam }) =>
      await apiClient.get<MonsterPage>(`/v1/books/${bookId}/monsters`, {
        params: buildParams(filters, pageParam),
      }),
    queryKey: [
      ...BOOKS_QUERY_KEY,
      'contents',
      bookId,
      'monsters',
      filters,
    ] as const,
    getNextPageParam: (lastPage) => nextOffset(lastPage.metadata),
  });
}

export function getBookSpellsInfiniteQueryOptions(
  bookId: string,
  filters: BookContentFilters,
): InfiniteQueryOptionsOf<SpellPage, BookContentsKey<'spells'>> {
  return infiniteQueryOptions({
    initialPageParam: 0,
    queryFn: async ({ pageParam }) =>
      await apiClient.get<SpellPage>(`/v1/books/${bookId}/spells`, {
        params: buildParams(filters, pageParam),
      }),
    queryKey: [
      ...BOOKS_QUERY_KEY,
      'contents',
      bookId,
      'spells',
      filters,
    ] as const,
    getNextPageParam: (lastPage) => nextOffset(lastPage.metadata),
  });
}

function buildParams(filters: BookContentFilters, offset: number) {
  return {
    ...(filters.search && { search: filters.search }),
    ...(filters.orderBy && { order_by: filters.orderBy }),
    limit: LIMIT,
    offset,
  };
}

// Pages are exhausted once offset + limit has covered the total count.
function nextOffset(metadata: MonsterPage['metadata']): number | undefined {
  const { count, limit, offset } = metadata.resultset;
  return offset + limit < count ? offset + limit : undefined;
}
