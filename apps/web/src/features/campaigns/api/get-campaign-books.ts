import type { components } from '@delvemoar/api-types';
import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';
import type { QueryOptionsOf } from '@/lib/react-query';

import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type CampaignBook = components['schemas']['BookSummary'];
export type CampaignBookListResponse =
  components['schemas']['PaginatedResultset_BookSummary_'];

// a campaign turns on a handful of books; one generous page covers them
const BOOKS_LIMIT = 100;

// nested under the campaign's detail key, so invalidating that covers this
export function getCampaignBooksQueryOptions(
  campaignId: string,
): QueryOptionsOf<
  CampaignBookListResponse,
  readonly [...typeof CAMPAIGNS_QUERY_KEY, 'detail', string, 'books']
> {
  return queryOptions({
    queryFn: async () => await getCampaignBooks(campaignId),
    queryKey: [...CAMPAIGNS_QUERY_KEY, 'detail', campaignId, 'books'] as const,
  });
}

async function getCampaignBooks(
  campaignId: string,
): Promise<CampaignBookListResponse> {
  return await apiClient.get<CampaignBookListResponse>(
    `/v1/campaigns/${campaignId}/books`,
    { params: { limit: BOOKS_LIMIT, order_by: 'name:asc' } },
  );
}
