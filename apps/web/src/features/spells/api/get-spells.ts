import type { components } from '@delvemoar/api-types';
import type { QueryClient } from '@tanstack/react-query';
import { infiniteQueryOptions } from '@tanstack/react-query';

import type { Edition } from '@/constants/editions';
import { apiClient } from '@/lib/api-client';
import type { InfiniteQueryOptionsOf } from '@/lib/react-query';

// `| undefined` on each optional field is required for
// `exactOptionalPropertyTypes: true`
export interface SpellFilters {
  readonly edition: Edition;
  readonly levelMax?: number | undefined;
  readonly levelMin?: number | undefined;
  readonly school?: string | undefined;
  readonly search?: string | undefined;
}

export type SpellListResponse =
  components['schemas']['PaginatedResultset_SpellSummary_'];
export type SpellSummary = components['schemas']['SpellSummary'];

const LIMIT = 20;

export function getSpellsInfiniteQueryOptions(
  filters: SpellFilters,
): InfiniteQueryOptionsOf<
  SpellListResponse,
  readonly ['spells', 'list', SpellFilters]
> {
  return infiniteQueryOptions({
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => await getSpells(filters, pageParam),
    queryKey: ['spells', 'list', filters] as const,
    getNextPageParam: (lastPage) => {
      const { count, limit, offset } = lastPage.metadata.resultset;
      return offset + limit < count ? offset + limit : undefined;
    },
  });
}

// {} matches the unfiltered list's cache key (react-query drops undefined keys)
export function prefetchSpells(
  queryClient: QueryClient,
  filters: SpellFilters,
): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  queryClient.prefetchInfiniteQuery(getSpellsInfiniteQueryOptions(filters));
}

async function getSpells(
  filters: SpellFilters,
  offset = 0,
): Promise<SpellListResponse> {
  return await apiClient.get<SpellListResponse>('/v1/spells', {
    params: {
      edition: filters.edition,
      ...(filters.search && { search: filters.search }),
      ...(filters.school && { school: filters.school }),
      ...(filters.levelMin !== undefined && { level_min: filters.levelMin }),
      ...(filters.levelMax !== undefined && { level_max: filters.levelMax }),
      limit: LIMIT,
      offset,
    },
  });
}
