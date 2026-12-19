import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import { getCampaignQueryOptions } from './get-campaign';
import { getCampaignMembersQueryOptions } from './get-campaign-members';
import { getCampaignsQueryOptions } from './get-campaigns';

interface MemberArgs {
  readonly campaignId: string;
  readonly handle: string;
}

export function useLeaveCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: removeMember,
    onSuccess: (_data, { campaignId }) => {
      // stale but not refetched: the page showing it is about to navigate
      // away, and the reader can't see it anymore, so a refetch would 404
      void queryClient.invalidateQueries({
        queryKey: getCampaignQueryOptions(campaignId).queryKey,
        refetchType: 'none',
      });
      void queryClient.invalidateQueries({
        queryKey: getCampaignsQueryOptions().queryKey,
      });
    },
  });
}

export function useRemovePlayer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: removeMember,
    onSuccess: (_data, { campaignId }) => {
      void queryClient.invalidateQueries({
        queryKey: getCampaignMembersQueryOptions(campaignId).queryKey,
      });
      // the player count, and so the etag, moved with the roster
      void queryClient.invalidateQueries({
        exact: true,
        queryKey: getCampaignQueryOptions(campaignId).queryKey,
      });
    },
  });
}

// one address for both: the owner removes anyone, a member only themselves
async function removeMember({ campaignId, handle }: MemberArgs): Promise<void> {
  await apiClient.delete(
    `/v1/campaigns/${campaignId}/members/${encodeURIComponent(handle)}`,
  );
}
