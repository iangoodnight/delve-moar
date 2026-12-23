import type { UseMutationResult } from '@tanstack/react-query';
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

// the invite's own address: its owner revokes it here, its invitee declines
export async function deleteInvite(inviteId: string): Promise<void> {
  await apiClient.delete(`/v1/campaign-invites/${inviteId}`);
}

export function useInvitePlayer(): UseMutationResult<
  CampaignInvite,
  Error,
  InvitePlayerArgs
> {
  const queryClient = useQueryClient();
  return useMutation({
    // every refusal (no such handle, already in, already invited) reads best
    // next to the field, so the form shows it rather than a toast
    meta: { suppressErrorToast: true },
    mutationFn: invitePlayer,
    onSuccess: (_invite, { campaignId }) => {
      queryClient.invalidateQueries({
        queryKey: getCampaignInvitesQueryOptions(campaignId).queryKey,
      });
    },
  });
}

export function useRevokeInvite(): UseMutationResult<
  void,
  Error,
  RevokeInviteArgs
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ inviteId }: RevokeInviteArgs) => {
      await deleteInvite(inviteId);
    },
    onSuccess: (_data, { campaignId }) => {
      queryClient.invalidateQueries({
        queryKey: getCampaignInvitesQueryOptions(campaignId).queryKey,
      });
    },
  });
}

async function invitePlayer({
  campaignId,
  handle,
}: InvitePlayerArgs): Promise<CampaignInvite> {
  return await apiClient.post<CampaignInvite>(
    `/v1/campaigns/${campaignId}/invites`,
    {
      handle,
    },
  );
}
