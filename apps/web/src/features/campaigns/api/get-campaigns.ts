import type { components } from '@delvemoar/api-types';
import type { QueryClient } from '@tanstack/react-query';
import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';
import type { QueryOptionsOf } from '@/lib/react-query';

export type CampaignListResponse =
  components['schemas']['PaginatedResultset_CampaignSummary_'];
export type CampaignSummary = components['schemas']['CampaignSummary'];

// root key for every campaigns query, so mutations can invalidate broadly
export const CAMPAIGNS_QUERY_KEY = ['campaigns'] as const;

// a user runs or plays in a handful; one generous page beats infinite scroll
const LIST_LIMIT = 100;

export function getCampaignsQueryOptions(): QueryOptionsOf<
  CampaignListResponse,
  readonly [...typeof CAMPAIGNS_QUERY_KEY, 'list']
> {
  return queryOptions({
    queryFn: getCampaigns,
    queryKey: [...CAMPAIGNS_QUERY_KEY, 'list'] as const,
  });
}

// account-scoped; an anonymous hover just no-ops on the 401
export function prefetchCampaigns(queryClient: QueryClient): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  queryClient.prefetchQuery(getCampaignsQueryOptions());
}

async function getCampaigns(): Promise<CampaignListResponse> {
  return await apiClient.get<CampaignListResponse>('/v1/campaigns', {
    params: { limit: LIST_LIMIT, order_by: 'name:asc' },
  });
}
