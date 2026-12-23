import { XCircleIcon } from '@phosphor-icons/react';
import type { ReactElement, Ref } from 'react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { ConfirmDestructive } from '@/components/ui/confirm-destructive';
import { Em } from '@/components/ui/typography';
import { notify } from '@/lib/notifications';

import { useRevokeInvite } from '../api/campaign-invites';
import type { CampaignInvite } from '../api/get-campaign-invites';

interface RevokeInviteDialogProps {
  readonly campaignId: string;
  readonly invite: CampaignInvite;
  // let the list move focus on once this invite's row is gone
  readonly onConfirm?: () => void;
  readonly triggerRef?: Ref<HTMLButtonElement>;
}

export function RevokeInviteDialog({
  campaignId,
  invite,
  onConfirm,
  triggerRef,
}: Readonly<RevokeInviteDialogProps>): ReactElement {
  const [open, setOpen] = useState(false);
  const revokeInvite = useRevokeInvite();
  const handle = invite.invitee.username;

  return (
    <ConfirmDestructive
      confirmLoading={revokeInvite.isPending}
      confirmText={
        <>
          <XCircleIcon aria-hidden="true" weight="bold" /> Revoke invite
        </>
      }
      description={
        <>
          Revoke the invite for <Em>{handle}</Em>? They can no longer join with
          it. You can invite them again later.
        </>
      }
      onConfirm={() => {
        onConfirm?.();
        // the row goes once the list refetches, so act on the promise rather
        // than on callbacks that die with it
        void revokeInvite
          .mutateAsync({ campaignId, inviteId: invite.id })
          .then(() => {
            setOpen(false);
            notify.info(`Invite for ${handle} revoked.`);
          })
          .catch(() => undefined);
      }}
      onOpenChange={setOpen}
      open={open}
      title="Revoke this invite?"
      trigger={
        <Button
          aria-label={`Revoke ${handle}'s invite`}
          color="red"
          ref={triggerRef}
          size="1"
          variant="soft"
        >
          Revoke
        </Button>
      }
    />
  );
}
