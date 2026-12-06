import { UserMinusIcon } from '@phosphor-icons/react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { ConfirmDestructive } from '@/components/ui/confirm-destructive';
import { Em } from '@/components/ui/typography';
import { notify } from '@/lib/notifications';

import { useRemovePlayer } from '../api/campaign-members';

interface RemovePlayerDialogProps {
  readonly campaignId: string;
  readonly handle: string;
}

export function RemovePlayerDialog({
  campaignId,
  handle,
}: Readonly<RemovePlayerDialogProps>) {
  const [open, setOpen] = useState(false);
  const removePlayer = useRemovePlayer();

  return (
    <ConfirmDestructive
      confirmLoading={removePlayer.isPending}
      confirmText={
        <>
          <UserMinusIcon aria-hidden="true" weight="bold" /> Remove player
        </>
      }
      description={
        <>
          Remove <Em>{handle}</Em> from this campaign? They lose access to its
          books. You can invite them again later.
        </>
      }
      onConfirm={() => {
        // the row goes once the roster refetches, so act on the promise
        void removePlayer.mutateAsync({ campaignId, handle }).then(
          () => {
            setOpen(false);
            notify.info(`Removed ${handle} from the campaign.`);
          },
          () => undefined,
        );
      }}
      onOpenChange={setOpen}
      open={open}
      title="Remove this player?"
      trigger={
        <Button
          aria-label={`Remove ${handle}`}
          color="red"
          size="1"
          variant="soft"
        >
          Remove
        </Button>
      }
    />
  );
}
