import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import { deleteInvite } from './campaign-invites';
import { getCampaignQueryOptions } from './get-campaign';
import type { CampaignMember } from './get-campaign-members';
import { getCampaignsQueryOptions } from './get-campaigns';
import type { MyCampaignInvite } from './get-my-invites';
import { getMyInvitesQueryOptions } from './get-my-invites';

// accepting an invite is joining the campaign's member collection with it
function acceptInvite({
  campaignId,
  id,
}: MyCampaignInvite): Promise<CampaignMember> {
  return apiClient.post<CampaignMember>(`/v1/campaigns/${campaignId}/members`, {
    inviteId: id,
  });
}

export function useAcceptInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: acceptInvite,
    onSuccess: (_member, { campaignId }) => {
      void queryClient.invalidateQueries({
        queryKey: getCampaignsQueryOptions().queryKey,
      });
      // anything cached about the campaign predates the membership
      void queryClient.invalidateQueries({
        queryKey: getCampaignQueryOptions(campaignId).queryKey,
      });
    },
    // spent or lapsed, the invite is gone either way
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: getMyInvitesQueryOptions().queryKey,
      });
    },
  });
}

export function useDeclineInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: MyCampaignInvite) => deleteInvite(id),
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: getMyInvitesQueryOptions().queryKey,
      });
    },
  });
}
