import type { components } from '@delvemoar/api-types';
import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';
import type { QueryOptionsOf } from '@/lib/react-query';

import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type CampaignInvite = components['schemas']['CampaignInviteSummary'];

// nested under the campaign's detail key, like its books and roster
export function getCampaignInvitesQueryOptions(
  campaignId: string,
): QueryOptionsOf<
  CampaignInvite[],
  readonly [...typeof CAMPAIGNS_QUERY_KEY, 'detail', string, 'invites']
> {
  return queryOptions({
    queryFn: async () => await getCampaignInvites(campaignId),
    queryKey: [
      ...CAMPAIGNS_QUERY_KEY,
      'detail',
      campaignId,
      'invites',
    ] as const,
  });
}

// the owner's view: pending, unexpired invites, sorted by handle
async function getCampaignInvites(
  campaignId: string,
): Promise<CampaignInvite[]> {
  return await apiClient.get<CampaignInvite[]>(
    `/v1/campaigns/${campaignId}/invites`,
  );
}
