import type { components } from '@delvemoar/api-types';
import type { QueryClient, UseQueryResult } from '@tanstack/react-query';
import { queryOptions, useQuery } from '@tanstack/react-query';

import type { Edition } from '@/constants/editions';
import { apiClient } from '@/lib/api-client';
import type { QueryConfig, QueryOptionsOf } from '@/lib/react-query';

// Monster is the codegenned MonsterDetail shape verbatim. The API
// validates the payload at the boundary via Pydantic; the FE no longer
// parses with Zod.
export type Monster = MonsterDetailResponse;

export type MonsterDetailResponse = components['schemas']['MonsterDetail'];

interface UseMonsterOptions {
  readonly edition: Edition;
  readonly queryConfig?: QueryConfig<typeof getMonsterQueryOptions>;
  readonly slug: string;
}

export function getMonsterQueryOptions(
  slug: string,
  edition: Edition,
): QueryOptionsOf<Monster, readonly ['monsters', 'detail', string, Edition]> {
  return queryOptions({
    queryFn: async () => await getMonster(slug, edition),
    queryKey: ['monsters', 'detail', slug, edition] as const,
  });
}

export function prefetchMonster(
  queryClient: QueryClient,
  slug: string,
  edition: Edition,
): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  queryClient.prefetchQuery(getMonsterQueryOptions(slug, edition));
}

export function useMonster({
  edition,
  queryConfig,
  slug,
}: UseMonsterOptions): UseQueryResult<Monster> {
  return useQuery({
    ...getMonsterQueryOptions(slug, edition),
    ...queryConfig,
  });
}

async function getMonster(slug: string, edition: Edition): Promise<Monster> {
  // book_memberships powers the add-to-book control; the API omits it for
  // anonymous requests.
  return await apiClient.get<Monster>(`/v1/monsters/${slug}`, {
    params: { edition, include: 'book_memberships' },
  });
}
