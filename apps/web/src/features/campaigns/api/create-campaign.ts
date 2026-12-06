import type { components } from '@delve-moar/api-types';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import type { Campaign } from './get-campaign';
import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export type CampaignCreate = components['schemas']['CampaignCreate'];

function createCampaign(data: CampaignCreate): Promise<Campaign> {
  return apiClient.post<Campaign>('/v1/campaigns', data);
}

export function useCreateCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createCampaign,
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: [...CAMPAIGNS_QUERY_KEY, 'list'],
      });
    },
  });
}
