import type { components } from '@delvemoar/api-types';
import type { QueryClient, UseQueryResult } from '@tanstack/react-query';
import { queryOptions, useQuery } from '@tanstack/react-query';

import { MS_PER_MINUTE } from '@/constants/time';
import { apiClient } from '@/lib/api-client';
import type { QueryConfig, QueryOptionsOf } from '@/lib/react-query';

import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type MyCampaignInvite = components['schemas']['MyCampaignInvite'];

interface UseMyInvitesOptions {
  readonly queryConfig?: QueryConfig<typeof getMyInvitesQueryOptions>;
}

export function getMyInvitesQueryOptions(): QueryOptionsOf<
  MyCampaignInvite[],
  readonly [...typeof CAMPAIGNS_QUERY_KEY, 'my-invites']
> {
  return queryOptions({
    queryFn: getMyInvites,
    queryKey: [...CAMPAIGNS_QUERY_KEY, 'my-invites'] as const,
    // nothing else tells an invitee yet, so look again when they come back
    // to the tab, at most once a minute
    refetchOnWindowFocus: true,
    staleTime: MS_PER_MINUTE,
  });
}

// account-scoped; an anonymous hover just no-ops on the 401
export function prefetchMyInvites(queryClient: QueryClient): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  queryClient.prefetchQuery(getMyInvitesQueryOptions());
}

export function useMyInvites({
  queryConfig,
}: UseMyInvitesOptions = {}): UseQueryResult<MyCampaignInvite[]> {
  return useQuery({
    ...getMyInvitesQueryOptions(),
    ...queryConfig,
  });
}

// invites addressed to the reader, newest first
async function getMyInvites(): Promise<MyCampaignInvite[]> {
  return await apiClient.get<MyCampaignInvite[]>('/v1/campaign-invites');
}
