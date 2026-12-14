import type { components } from '@delve-moar/api-types';
import {
  type QueryClient,
  queryOptions,
  useQuery,
} from '@tanstack/react-query';

import type { Edition } from '@/constants/editions';
import { apiClient } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';

export type MonsterDetailResponse = components['schemas']['MonsterDetail'];

// Monster is the codegenned MonsterDetail shape verbatim. The API
// validates the payload at the boundary via Pydantic; the FE no longer
// parses with Zod.
export type Monster = MonsterDetailResponse;

function getMonster(slug: string, edition: Edition): Promise<Monster> {
  // book_memberships powers the add-to-book control; the API omits it for
  // anonymous requests.
  return apiClient.get<Monster>(`/v1/monsters/${slug}`, {
    params: { edition, include: 'book_memberships' },
  });
}

export function getMonsterQueryOptions(slug: string, edition: Edition) {
  return queryOptions({
    queryKey: ['monsters', 'detail', slug, edition] as const,
    queryFn: () => getMonster(slug, edition),
  });
}

export function prefetchMonster(
  queryClient: QueryClient,
  slug: string,
  edition: Edition,
): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  void queryClient.prefetchQuery(getMonsterQueryOptions(slug, edition));
}

interface UseMonsterOptions {
  slug: string;
  edition: Edition;
  queryConfig?: QueryConfig<typeof getMonsterQueryOptions>;
}

export function useMonster({ slug, edition, queryConfig }: UseMonsterOptions) {
  return useQuery({
    ...getMonsterQueryOptions(slug, edition),
    ...queryConfig,
  });
}
