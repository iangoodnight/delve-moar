import type { components } from '@delve-moar/api-types';
import { type QueryClient, queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

export type CampaignSummary = components['schemas']['CampaignSummary'];
export type CampaignListResponse =
  components['schemas']['PaginatedResultset_CampaignSummary_'];

// root key for every campaigns query, so mutations can invalidate broadly
export const CAMPAIGNS_QUERY_KEY = ['campaigns'] as const;

// a user runs or plays in a handful; one generous page beats infinite scroll
const LIST_LIMIT = 100;

function getCampaigns(): Promise<CampaignListResponse> {
  return apiClient.get<CampaignListResponse>('/v1/campaigns', {
    params: { order_by: 'name:asc', limit: LIST_LIMIT },
  });
}

export function getCampaignsQueryOptions() {
  return queryOptions({
    queryKey: [...CAMPAIGNS_QUERY_KEY, 'list'] as const,
    queryFn: getCampaigns,
  });
}

// account-scoped; an anonymous hover just no-ops on the 401
export function prefetchCampaigns(queryClient: QueryClient): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  void queryClient.prefetchQuery(getCampaignsQueryOptions());
}
