import type { components } from '@delve-moar/api-types';
import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type CampaignBook = components['schemas']['BookSummary'];
export type CampaignBookListResponse =
  components['schemas']['PaginatedResultset_BookSummary_'];

// a campaign turns on a handful of books; one generous page covers them
const BOOKS_LIMIT = 100;

function getCampaignBooks(
  campaignId: string,
): Promise<CampaignBookListResponse> {
  return apiClient.get<CampaignBookListResponse>(
    `/v1/campaigns/${campaignId}/books`,
    { params: { order_by: 'name:asc', limit: BOOKS_LIMIT } },
  );
}

// nested under the campaign's detail key, so invalidating that covers this
export function getCampaignBooksQueryOptions(campaignId: string) {
  return queryOptions({
    queryKey: [...CAMPAIGNS_QUERY_KEY, 'detail', campaignId, 'books'] as const,
    queryFn: () => getCampaignBooks(campaignId),
  });
}
