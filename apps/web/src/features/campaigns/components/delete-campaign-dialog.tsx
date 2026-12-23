import { TrashIcon } from '@phosphor-icons/react';
import type { ReactElement, ReactNode } from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { ConfirmDestructive } from '@/components/ui/confirm-destructive';
import { Em, Text } from '@/components/ui/typography';
import { paths } from '@/config/paths';
import { notify } from '@/lib/notifications';

import { useDeleteCampaign } from '../api/delete-campaign';

interface DeleteCampaignDialogProps {
  readonly campaignId: string;
  readonly campaignName: string;
  readonly children: ReactNode;
}

// lives on the campaign's page, so a delete leaves it for the list
export function DeleteCampaignDialog({
  campaignId,
  campaignName,
  children,
}: Readonly<DeleteCampaignDialogProps>): ReactElement {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const campaignDeletion = useDeleteCampaign();

  return (
    <ConfirmDestructive
      confirmLoading={campaignDeletion.isPending}
      confirmText={
        <>
          <TrashIcon aria-hidden="true" weight="bold" /> Delete campaign
        </>
      }
      description={
        <Text>
          Are you sure you want to delete the campaign <Em>{campaignName}</Em>?
          Its players lose access to its books, and its pending invites are
          cancelled. Your books and their contents stay in your account. This
          action cannot be undone.
        </Text>
      }
      onConfirm={() => {
        campaignDeletion.mutate(campaignId, {
          onSuccess: () => {
            setOpen(false);
            notify.info(`Campaign "${campaignName}" deleted.`);
            navigate(paths.accountCampaigns.getHref(), { replace: true });
          },
        });
      }}
      onOpenChange={setOpen}
      open={open}
      title="Delete this campaign?"
      trigger={children}
    />
  );
}
