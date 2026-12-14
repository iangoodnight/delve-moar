import { PlusIcon, UsersThreeIcon } from '@phosphor-icons/react';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

import { CampaignFormDialog } from './campaign-form-dialog';

export function CampaignsEmptyState() {
  return (
    <EmptyState
      action={
        <CampaignFormDialog>
          <Button size="3">
            <PlusIcon aria-hidden="true" weight="bold" />
            Create your first campaign
          </Button>
        </CampaignFormDialog>
      }
      description="A campaign gathers your players and shares your books with them. Create one to get started."
      icon={UsersThreeIcon}
      title="No campaigns yet"
    />
  );
}
