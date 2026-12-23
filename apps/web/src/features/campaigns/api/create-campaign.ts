import type { components } from '@delvemoar/api-types';
import type { UseMutationResult } from '@tanstack/react-query';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import type { Campaign } from './get-campaign';
import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type CampaignCreate = components['schemas']['CampaignCreate'];

export function useCreateCampaign(): UseMutationResult<
  Campaign,
  Error,
  CampaignCreate
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createCampaign,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...CAMPAIGNS_QUERY_KEY, 'list'],
      });
    },
  });
}

async function createCampaign(data: CampaignCreate): Promise<Campaign> {
  return await apiClient.post<Campaign>('/v1/campaigns', data);
}
