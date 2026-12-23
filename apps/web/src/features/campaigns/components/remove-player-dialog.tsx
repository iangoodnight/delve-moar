import { UserMinusIcon } from '@phosphor-icons/react';
import type { ReactElement, Ref } from 'react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { ConfirmDestructive } from '@/components/ui/confirm-destructive';
import { Em } from '@/components/ui/typography';
import { notify } from '@/lib/notifications';

import { useRemovePlayer } from '../api/campaign-members';

interface RemovePlayerDialogProps {
  readonly campaignId: string;
  readonly handle: string;
  // let the roster move focus on once this player's row is gone
  readonly onConfirm?: () => void;
  readonly triggerRef?: Ref<HTMLButtonElement>;
}

export function RemovePlayerDialog({
  campaignId,
  handle,
  onConfirm,
  triggerRef,
}: Readonly<RemovePlayerDialogProps>): ReactElement {
  const [open, setOpen] = useState(false);
  const playerRemoval = useRemovePlayer();

  return (
    <ConfirmDestructive
      confirmLoading={playerRemoval.isPending}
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
        onConfirm?.();
        // the row goes once the roster refetches, so act on the promise
        void playerRemoval
          .mutateAsync({ campaignId, handle })
          .then(() => {
            setOpen(false);
            notify.info(`Removed ${handle} from the campaign.`);
          })
          .catch(() => undefined);
      }}
      onOpenChange={setOpen}
      open={open}
      title="Remove this player?"
      trigger={
        <Button
          aria-label={`Remove ${handle}`}
          color="red"
          ref={triggerRef}
          size="1"
          variant="soft"
        >
          Remove
        </Button>
      }
    />
  );
}
