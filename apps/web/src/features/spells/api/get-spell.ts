import type { components } from '@delvemoar/api-types';
import type { QueryClient, UseQueryResult } from '@tanstack/react-query';
import { queryOptions, useQuery } from '@tanstack/react-query';

import type { Edition } from '@/constants/editions';
import { apiClient } from '@/lib/api-client';
import type { QueryConfig, QueryOptionsOf } from '@/lib/react-query';

// Spell is the codegenned SpellDetail shape verbatim. The API validates
// the payload at the boundary via Pydantic; the FE no longer parses
// with Zod.
export type Spell = SpellDetailResponse;

export type SpellDetailResponse = components['schemas']['SpellDetail'];

interface UseSpellOptions {
  readonly edition: Edition;
  readonly queryConfig?: QueryConfig<typeof getSpellQueryOptions>;
  readonly slug: string;
}

export function getSpellQueryOptions(
  slug: string,
  edition: Edition,
): QueryOptionsOf<Spell, readonly ['spells', 'detail', string, Edition]> {
  return queryOptions({
    queryFn: async () => await getSpell(slug, edition),
    queryKey: ['spells', 'detail', slug, edition] as const,
  });
}

export function prefetchSpell(
  queryClient: QueryClient,
  slug: string,
  edition: Edition,
): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  queryClient.prefetchQuery(getSpellQueryOptions(slug, edition));
}

export function useSpell({
  edition,
  queryConfig,
  slug,
}: UseSpellOptions): UseQueryResult<Spell> {
  return useQuery({
    ...getSpellQueryOptions(slug, edition),
    ...queryConfig,
  });
}

async function getSpell(slug: string, edition: Edition): Promise<Spell> {
  // book_memberships powers the add-to-book control; the API omits it for
  // anonymous requests.
  return await apiClient.get<Spell>(`/v1/spells/${slug}`, {
    params: { edition, include: 'book_memberships' },
  });
}
