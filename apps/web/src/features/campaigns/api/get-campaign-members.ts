import type { components } from '@delvemoar/api-types';
import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';
import type { QueryOptionsOf } from '@/lib/react-query';

import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type CampaignMember = components['schemas']['CampaignMemberSummary'];

// nested under the campaign's detail key, like its books
export function getCampaignMembersQueryOptions(
  campaignId: string,
): QueryOptionsOf<
  CampaignMember[],
  readonly [...typeof CAMPAIGNS_QUERY_KEY, 'detail', string, 'members']
> {
  return queryOptions({
    queryFn: async () => await getCampaignMembers(campaignId),
    queryKey: [
      ...CAMPAIGNS_QUERY_KEY,
      'detail',
      campaignId,
      'members',
    ] as const,
  });
}

// the whole roster, sorted by handle; the owner isn't a member, so not in it
async function getCampaignMembers(
  campaignId: string,
): Promise<CampaignMember[]> {
  return await apiClient.get<CampaignMember[]>(
    `/v1/campaigns/${campaignId}/members`,
  );
}
