import type { components } from '@delve-moar/api-types';
import {
  type QueryClient,
  queryOptions,
  useQuery,
} from '@tanstack/react-query';

import type { Edition } from '@/constants/editions';
import { apiClient } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';

export type ItemDetailResponse = components['schemas']['ItemDetail'];

// Item is the codegenned ItemDetail shape verbatim. The API validates the
// payload at the boundary via Pydantic; the FE no longer parses with Zod.
// `Item` stays as an alias rather than `= ItemDetailResponse` for callers
// who imported the named type before the boundary parse went away.
export type Item = ItemDetailResponse;

function getItem(slug: string, edition: Edition): Promise<Item> {
  // book_memberships powers the add-to-book control; the API omits it for
  // anonymous requests.
  return apiClient.get<Item>(`/v1/items/${slug}`, {
    params: { edition, include: 'book_memberships' },
  });
}

export function getItemQueryOptions(slug: string, edition: Edition) {
  return queryOptions({
    queryKey: ['items', 'detail', slug, edition] as const,
    queryFn: () => getItem(slug, edition),
  });
}

export function prefetchItem(
  queryClient: QueryClient,
  slug: string,
  edition: Edition,
): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  void queryClient.prefetchQuery(getItemQueryOptions(slug, edition));
}

interface UseItemOptions {
  slug: string;
  edition: Edition;
  queryConfig?: QueryConfig<typeof getItemQueryOptions>;
}

export function useItem({ slug, edition, queryConfig }: UseItemOptions) {
  return useQuery({
    ...getItemQueryOptions(slug, edition),
    ...queryConfig,
  });
}
