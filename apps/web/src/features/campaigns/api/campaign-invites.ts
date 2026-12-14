import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import type { CampaignInvite } from './get-campaign-invites';
import { getCampaignInvitesQueryOptions } from './get-campaign-invites';

interface InvitePlayerArgs {
  readonly campaignId: string;
  readonly handle: string;
}

interface RevokeInviteArgs {
  readonly campaignId: string;
  readonly inviteId: string;
}

function invitePlayer({
  campaignId,
  handle,
}: InvitePlayerArgs): Promise<CampaignInvite> {
  return apiClient.post<CampaignInvite>(`/v1/campaigns/${campaignId}/invites`, {
    handle,
  });
}

// the invite's own address: its owner revokes it here, its invitee declines
export async function deleteInvite(inviteId: string): Promise<void> {
  await apiClient.delete(`/v1/campaign-invites/${inviteId}`);
}

export function useInvitePlayer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: invitePlayer,
    // every refusal (no such handle, already in, already invited) reads best
    // next to the field, so the form shows it rather than a toast
    meta: { suppressErrorToast: true },
    onSuccess: (_invite, { campaignId }) => {
      void queryClient.invalidateQueries({
        queryKey: getCampaignInvitesQueryOptions(campaignId).queryKey,
      });
    },
  });
}

export function useRevokeInvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ inviteId }: RevokeInviteArgs) => deleteInvite(inviteId),
    onSuccess: (_data, { campaignId }) => {
      void queryClient.invalidateQueries({
        queryKey: getCampaignInvitesQueryOptions(campaignId).queryKey,
      });
    },
  });
}
