import type { components } from '@delve-moar/api-types';
import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type CampaignMember = components['schemas']['CampaignMemberSummary'];

// the whole roster, sorted by handle; the owner isn't a member, so not in it
function getCampaignMembers(campaignId: string): Promise<CampaignMember[]> {
  return apiClient.get<CampaignMember[]>(`/v1/campaigns/${campaignId}/members`);
}

// nested under the campaign's detail key, like its books
export function getCampaignMembersQueryOptions(campaignId: string) {
  return queryOptions({
    queryKey: [
      ...CAMPAIGNS_QUERY_KEY,
      'detail',
      campaignId,
      'members',
    ] as const,
    queryFn: () => getCampaignMembers(campaignId),
  });
}
