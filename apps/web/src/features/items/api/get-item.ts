import type { components } from '@delvemoar/api-types';
import type { QueryClient, UseQueryResult } from '@tanstack/react-query';
import { queryOptions, useQuery } from '@tanstack/react-query';

import type { Edition } from '@/constants/editions';
import { apiClient } from '@/lib/api-client';
import type { QueryConfig, QueryOptionsOf } from '@/lib/react-query';

// Item is the codegenned ItemDetail shape verbatim. The API validates the
// payload at the boundary via Pydantic; the FE no longer parses with Zod.
// `Item` stays as an alias rather than `= ItemDetailResponse` for callers
// who imported the named type before the boundary parse went away.
export type Item = ItemDetailResponse;

export type ItemDetailResponse = components['schemas']['ItemDetail'];

interface UseItemOptions {
  readonly edition: Edition;
  readonly queryConfig?: QueryConfig<typeof getItemQueryOptions>;
  readonly slug: string;
}

export function getItemQueryOptions(
  slug: string,
  edition: Edition,
): QueryOptionsOf<Item, readonly ['items', 'detail', string, Edition]> {
  return queryOptions({
    queryFn: async () => await getItem(slug, edition),
    queryKey: ['items', 'detail', slug, edition] as const,
  });
}

export function prefetchItem(
  queryClient: QueryClient,
  slug: string,
  edition: Edition,
): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  queryClient.prefetchQuery(getItemQueryOptions(slug, edition));
}

export function useItem({
  edition,
  queryConfig,
  slug,
}: UseItemOptions): UseQueryResult<Item> {
  return useQuery({
    ...getItemQueryOptions(slug, edition),
    ...queryConfig,
  });
}

async function getItem(slug: string, edition: Edition): Promise<Item> {
  // book_memberships powers the add-to-book control; the API omits it for
  // anonymous requests.
  return await apiClient.get<Item>(`/v1/items/${slug}`, {
    params: { edition, include: 'book_memberships' },
  });
}
