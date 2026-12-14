import type { components } from '@delve-moar/api-types';
import {
  type QueryClient,
  queryOptions,
  useQuery,
} from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';

import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type MyCampaignInvite = components['schemas']['MyCampaignInvite'];

// invites addressed to the reader, newest first
function getMyInvites(): Promise<MyCampaignInvite[]> {
  return apiClient.get<MyCampaignInvite[]>('/v1/campaign-invites');
}

export function getMyInvitesQueryOptions() {
  return queryOptions({
    queryKey: [...CAMPAIGNS_QUERY_KEY, 'my-invites'] as const,
    queryFn: getMyInvites,
    // nothing else tells an invitee yet, so look again when they come back
    // to the tab, at most once a minute
    staleTime: 60 * 1_000,
    refetchOnWindowFocus: true,
  });
}

// account-scoped; an anonymous hover just no-ops on the 401
export function prefetchMyInvites(queryClient: QueryClient): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  void queryClient.prefetchQuery(getMyInvitesQueryOptions());
}

interface UseMyInvitesOptions {
  queryConfig?: QueryConfig<typeof getMyInvitesQueryOptions>;
}

export function useMyInvites({ queryConfig }: UseMyInvitesOptions = {}) {
  return useQuery({
    ...getMyInvitesQueryOptions(),
    ...queryConfig,
  });
}
