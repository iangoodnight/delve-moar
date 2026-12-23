import type { components } from '@delvemoar/api-types';
import type { QueryClient } from '@tanstack/react-query';
import { infiniteQueryOptions } from '@tanstack/react-query';

import type { Edition } from '@/constants/editions';
import { apiClient } from '@/lib/api-client';
import type { InfiniteQueryOptionsOf } from '@/lib/react-query';

// `| undefined` on each optional field is required for
// `exactOptionalPropertyTypes: true`
export interface ItemFilters {
  readonly category?: string | undefined;
  readonly edition: Edition;
  readonly rarity?: string | undefined;
  readonly search?: string | undefined;
}

export type ItemListResponse =
  components['schemas']['PaginatedResultset_ItemSummary_'];
export type ItemSummary = components['schemas']['ItemSummary'];

const LIMIT = 20;

export function getItemsInfiniteQueryOptions(
  filters: ItemFilters,
): InfiniteQueryOptionsOf<
  ItemListResponse,
  readonly ['items', 'list', ItemFilters]
> {
  return infiniteQueryOptions({
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => await getItems(filters, pageParam),
    queryKey: ['items', 'list', filters] as const,
    getNextPageParam: (lastPage) => {
      const { count, limit, offset } = lastPage.metadata.resultset;
      return offset + limit < count ? offset + limit : undefined;
    },
  });
}

// {} matches the unfiltered list's cache key (react-query drops undefined keys)
export function prefetchItems(
  queryClient: QueryClient,
  filters: ItemFilters,
): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  queryClient.prefetchInfiniteQuery(getItemsInfiniteQueryOptions(filters));
}

async function getItems(
  filters: ItemFilters,
  offset = 0,
): Promise<ItemListResponse> {
  return await apiClient.get<ItemListResponse>('/v1/items', {
    params: {
      edition: filters.edition,
      ...(filters.search && { search: filters.search }),
      ...(filters.category && { item_category: filters.category }),
      ...(filters.rarity && { rarity: filters.rarity }),
      limit: LIMIT,
      offset,
    },
  });
}
