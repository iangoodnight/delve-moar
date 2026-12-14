import type { components } from '@delve-moar/api-types';
import { queryOptions } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type CampaignInvite = components['schemas']['CampaignInviteSummary'];

// the owner's view: pending, unexpired invites, sorted by handle
function getCampaignInvites(campaignId: string): Promise<CampaignInvite[]> {
  return apiClient.get<CampaignInvite[]>(`/v1/campaigns/${campaignId}/invites`);
}

// nested under the campaign's detail key, like its books and roster
export function getCampaignInvitesQueryOptions(campaignId: string) {
  return queryOptions({
    queryKey: [
      ...CAMPAIGNS_QUERY_KEY,
      'detail',
      campaignId,
      'invites',
    ] as const,
    queryFn: () => getCampaignInvites(campaignId),
  });
}
