import type { UseMutationResult } from '@tanstack/react-query';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import { deleteInvite } from './campaign-invites';
import { getCampaignQueryOptions } from './get-campaign';
import type { CampaignMember } from './get-campaign-members';
import { getCampaignsQueryOptions } from './get-campaigns';
import type { MyCampaignInvite } from './get-my-invites';
import { getMyInvitesQueryOptions } from './get-my-invites';

export function useAcceptInvite(): UseMutationResult<
  CampaignMember,
  Error,
  MyCampaignInvite
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: acceptInvite,
    // spent or lapsed, the invite is gone either way
    onSettled: () => {
      queryClient.invalidateQueries({
        queryKey: getMyInvitesQueryOptions().queryKey,
      });
    },
    onSuccess: (_member, { campaignId }) => {
      queryClient.invalidateQueries({
        queryKey: getCampaignsQueryOptions().queryKey,
      });
      // anything cached about the campaign predates the membership
      queryClient.invalidateQueries({
        queryKey: getCampaignQueryOptions(campaignId).queryKey,
      });
    },
  });
}

export function useDeclineInvite(): UseMutationResult<
  void,
  Error,
  MyCampaignInvite
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: MyCampaignInvite) => {
      await deleteInvite(id);
    },
    onSettled: () => {
      queryClient.invalidateQueries({
        queryKey: getMyInvitesQueryOptions().queryKey,
      });
    },
  });
}

// accepting an invite is joining the campaign's member collection with it
async function acceptInvite({
  campaignId,
  id,
}: MyCampaignInvite): Promise<CampaignMember> {
  return await apiClient.post<CampaignMember>(
    `/v1/campaigns/${campaignId}/members`,
    {
      inviteId: id,
    },
  );
}
