import type { components } from '@delvemoar/api-types';
import type { QueryClient } from '@tanstack/react-query';
import { infiniteQueryOptions } from '@tanstack/react-query';

import type { Edition } from '@/constants/editions';
import { apiClient } from '@/lib/api-client';
import type { InfiniteQueryOptionsOf } from '@/lib/react-query';

// `| undefined` on each optional field is required for
// `exactOptionalPropertyTypes: true`. It lets callers pass either an absent
// property or an explicit undefined, which matches how the URL-derived hook
// assigns each field.
export interface MonsterFilters {
  readonly crMax?: number | undefined;
  readonly crMin?: number | undefined;
  readonly edition: Edition;
  readonly search?: string | undefined;
  readonly type?: string | undefined;
}

export type MonsterListResponse =
  components['schemas']['PaginatedResultset_MonsterSummary_'];
export type MonsterSummary = components['schemas']['MonsterSummary'];

const LIMIT = 20;

export function getMonstersInfiniteQueryOptions(
  filters: MonsterFilters,
): InfiniteQueryOptionsOf<
  MonsterListResponse,
  readonly ['monsters', 'list', MonsterFilters]
> {
  return infiniteQueryOptions({
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => await getMonsters(filters, pageParam),
    queryKey: ['monsters', 'list', filters] as const,
    getNextPageParam: (lastPage) => {
      const { count, limit, offset } = lastPage.metadata.resultset;
      return offset + limit < count ? offset + limit : undefined;
    },
  });
}

// { edition } matches the unfiltered list's cache key (react-query drops
// undefined keys)
export function prefetchMonsters(
  queryClient: QueryClient,
  filters: MonsterFilters,
): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  queryClient.prefetchInfiniteQuery(getMonstersInfiniteQueryOptions(filters));
}

async function getMonsters(
  filters: MonsterFilters,
  offset = 0,
): Promise<MonsterListResponse> {
  return await apiClient.get<MonsterListResponse>('/v1/monsters', {
    params: {
      edition: filters.edition,
      ...(filters.search && { search: filters.search }),
      ...(filters.type && { type: filters.type }),
      ...(filters.crMin !== undefined && { cr_min: filters.crMin }),
      ...(filters.crMax !== undefined && { cr_max: filters.crMax }),
      limit: LIMIT,
      offset,
    },
  });
}
