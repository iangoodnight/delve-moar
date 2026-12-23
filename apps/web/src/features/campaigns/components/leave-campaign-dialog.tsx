import { SignOutIcon } from '@phosphor-icons/react';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { ConfirmDestructive } from '@/components/ui/confirm-destructive';
import { Em } from '@/components/ui/typography';
import { paths } from '@/config/paths';
import { notify } from '@/lib/notifications';

import { useLeaveCampaign } from '../api/campaign-members';

interface LeaveCampaignDialogProps {
  readonly campaignId: string;
  readonly campaignName: string;
  // the reader's own handle: a member leaves by removing themselves
  readonly handle: string;
}

// lives on the campaign's page, so leaving goes back to the list
export function LeaveCampaignDialog({
  campaignId,
  campaignName,
  handle,
}: Readonly<LeaveCampaignDialogProps>): ReactElement {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const leaveCampaign = useLeaveCampaign();

  return (
    <ConfirmDestructive
      confirmLoading={leaveCampaign.isPending}
      confirmText={
        <>
          <SignOutIcon aria-hidden="true" weight="bold" /> Leave campaign
        </>
      }
      description={
        <>
          Leave <Em>{campaignName}</Em>? You lose access to its books, and the
          DM has to invite you again for you to rejoin.
        </>
      }
      onConfirm={() => {
        leaveCampaign.mutate(
          { campaignId, handle },
          {
            onSuccess: () => {
              setOpen(false);
              notify.info(`You left "${campaignName}".`);
              navigate(paths.accountCampaigns.getHref(), {
                replace: true,
              });
            },
          },
        );
      }}
      onOpenChange={setOpen}
      open={open}
      title="Leave this campaign?"
      trigger={
        <Button color="red" variant="soft">
          <SignOutIcon aria-hidden="true" /> Leave
        </Button>
      }
    />
  );
}
