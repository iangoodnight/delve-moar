import type { components } from '@delvemoar/api-types';
import type { QueryClient, UseQueryResult } from '@tanstack/react-query';
import { queryOptions, useQuery } from '@tanstack/react-query';

import type { WithEtag } from '@/lib/api-client';
import { requestWithEtag } from '@/lib/api-client';
import type { QueryConfig, QueryOptionsOf } from '@/lib/react-query';

import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type Campaign = components['schemas']['CampaignDetail'];
// the detail plus the ETag an edit sends back as If-Match
export type CampaignVersion = WithEtag<Campaign>;

interface UseCampaignOptions {
  readonly campaignId: string;
  readonly queryConfig?: QueryConfig<typeof getCampaignQueryOptions>;
}

// the campaign's books and roster nest under this key, so invalidating it
// covers them too
export function getCampaignQueryOptions(
  campaignId: string,
): QueryOptionsOf<
  CampaignVersion,
  readonly [...typeof CAMPAIGNS_QUERY_KEY, 'detail', string]
> {
  return queryOptions({
    queryFn: async () => await getCampaign(campaignId),
    queryKey: [...CAMPAIGNS_QUERY_KEY, 'detail', campaignId] as const,
  });
}

export function prefetchCampaign(
  queryClient: QueryClient,
  campaignId: string,
): void {
  // react-query deprecated prefetch* in 5.102 (removed in v6); migrate in #400
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
  queryClient.prefetchQuery(getCampaignQueryOptions(campaignId));
}

export function useCampaign({
  campaignId,
  queryConfig,
}: UseCampaignOptions): UseQueryResult<CampaignVersion> {
  return useQuery({
    ...getCampaignQueryOptions(campaignId),
    ...queryConfig,
  });
}

async function getCampaign(campaignId: string): Promise<CampaignVersion> {
  return await requestWithEtag<Campaign>({
    method: 'get',
    url: `/v1/campaigns/${campaignId}`,
  });
}
