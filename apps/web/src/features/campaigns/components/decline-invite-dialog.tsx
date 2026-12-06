import { XIcon } from '@phosphor-icons/react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { ConfirmDestructive } from '@/components/ui/confirm-destructive';
import { Em } from '@/components/ui/typography';
import { notify } from '@/lib/notifications';

import type { MyCampaignInvite } from '../api/get-my-invites';
import { useDeclineInvite } from '../api/my-invites';

interface DeclineInviteDialogProps {
  readonly invite: MyCampaignInvite;
}

export function DeclineInviteDialog({
  invite,
}: Readonly<DeclineInviteDialogProps>) {
  const [open, setOpen] = useState(false);
  const declineInvite = useDeclineInvite();

  return (
    <ConfirmDestructive
      confirmLoading={declineInvite.isPending}
      confirmText={
        <>
          <XIcon aria-hidden="true" weight="bold" /> Decline invite
        </>
      }
      description={
        <>
          Decline the invite to <Em>{invite.campaignName}</Em>? To join later,{' '}
          {invite.owner.username} has to invite you again.
        </>
      }
      onConfirm={() => {
        // the row goes once the invites refetch, so act on the promise
        void declineInvite.mutateAsync(invite).then(
          () => {
            setOpen(false);
            notify.info(`Declined the invite to "${invite.campaignName}".`);
          },
          () => undefined,
        );
      }}
      onOpenChange={setOpen}
      open={open}
      title="Decline this invite?"
      trigger={
        <Button
          aria-label={`Decline the invite to ${invite.campaignName}`}
          color="gray"
          variant="soft"
        >
          Decline
        </Button>
      }
    />
  );
}
