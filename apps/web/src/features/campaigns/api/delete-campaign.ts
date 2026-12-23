import type { UseMutationResult } from '@tanstack/react-query';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import { getCampaignQueryOptions } from './get-campaign';
import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export function useDeleteCampaign(): UseMutationResult<void, Error, string> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteCampaign,
    onSuccess: (_data, campaignId) => {
      // mark the detail stale without refetching it: the page showing it is
      // about to navigate away, and a refetch now would flash a 404
      queryClient.invalidateQueries({
        queryKey: getCampaignQueryOptions(campaignId).queryKey,
        refetchType: 'none',
      });
      queryClient.invalidateQueries({
        queryKey: [...CAMPAIGNS_QUERY_KEY, 'list'],
      });
    },
  });
}

async function deleteCampaign(campaignId: string): Promise<void> {
  await apiClient.delete(`/v1/campaigns/${campaignId}`);
}
