import type { components } from '@delve-moar/api-types';
import {
  type QueryClient,
  queryOptions,
  useQuery,
} from '@tanstack/react-query';

import { requestWithEtag, type WithEtag } from '@/lib/api-client';
import type { QueryConfig } from '@/lib/react-query';

import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type Campaign = components['schemas']['CampaignDetail'];
// the detail plus the ETag an edit sends back as If-Match
export type CampaignVersion = WithEtag<Campaign>;

function getCampaign(campaignId: string): Promise<CampaignVersion> {
  return requestWithEtag<Campaign>({
    method: 'get',
    url: `/v1/campaigns/${campaignId}`,
  });
}

// the campaign's books and roster nest under this key, so invalidating it
// covers them too
export function getCampaignQueryOptions(campaignId: string) {
  return queryOptions({
    queryKey: [...CAMPAIGNS_QUERY_KEY, 'detail', campaignId] as const,
    queryFn: () => getCampaign(campaignId),
  });
}

export function prefetchCampaign(
  queryClient: QueryClient,
  campaignId: string,
): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  void queryClient.prefetchQuery(getCampaignQueryOptions(campaignId));
}

interface UseCampaignOptions {
  campaignId: string;
  queryConfig?: QueryConfig<typeof getCampaignQueryOptions>;
}

export function useCampaign({ campaignId, queryConfig }: UseCampaignOptions) {
  return useQuery({
    ...getCampaignQueryOptions(campaignId),
    ...queryConfig,
  });
}
