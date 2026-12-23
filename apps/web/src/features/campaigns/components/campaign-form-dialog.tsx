import { UsersThreeIcon } from '@phosphor-icons/react';
import type { ReactElement, ReactNode } from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Callout } from '@/components/ui/callout';
import { FormTextArea, FormTextField } from '@/components/ui/form';
import { FormDialog } from '@/components/ui/form-dialog';
import { paths } from '@/config/paths';
import { notify } from '@/lib/notifications';

import { useCreateCampaign } from '../api/create-campaign';
import type { Campaign, CampaignVersion } from '../api/get-campaign';
import type { CampaignUpdate } from '../api/update-campaign';
import {
  CampaignEditConflictError,
  useUpdateCampaign,
} from '../api/update-campaign';
import type { CampaignFormValues } from '../schemas';
import { campaignFormSchema } from '../schemas';

const FIELDS = ['name', 'description'] as const;

interface CampaignFormDialogProps {
  // present -> edit that version; absent -> create a new campaign
  readonly campaign?: CampaignVersion;
  readonly children: ReactNode;
}

export function CampaignFormDialog({
  campaign,
  children,
}: Readonly<CampaignFormDialogProps>): ReactElement {
  const navigate = useNavigate();
  const campaignCreation = useCreateCampaign();
  const campaignUpdate = useUpdateCampaign();
  // the version an edit started from: pinned on open, so a background refetch
  // can't move it, and advanced only when the user has seen a conflict
  const [base, setBase] = useState(campaign);
  const isEdit = campaign !== undefined;
  const hasConflict = campaignUpdate.error instanceof CampaignEditConflictError;
  const isPending = campaignCreation.isPending || campaignUpdate.isPending;

  return (
    <FormDialog
      defaultValues={isEdit ? toFormValues(campaign.body) : undefined}
      description={
        isEdit
          ? 'Rename this campaign or update its description.'
          : 'Name your campaign. Next, turn on the books its players should see.'
      }
      onOpenChange={(open) => {
        if (!open) {
          return;
        }

        setBase(campaign);
        campaignUpdate.reset();
      }}
      onSubmit={(values, methods, close) => {
        if (isEdit) {
          const startedFrom = base ?? campaign;
          const data = changedFields(values, startedFrom.body);
          if (Object.keys(data).length === 0) {
            close();
            return;
          }
          campaignUpdate.mutate(
            { base: startedFrom, campaignId: campaign.body.id, data },
            {
              onError: (error) => {
                if (!(error instanceof CampaignEditConflictError)) {
                  return;
                }
                // show the latest wherever the user changed nothing, keep
                // their edits, and let a second save apply them knowingly
                const start = toFormValues(startedFrom.body);
                const latest = toFormValues(error.latest.body);
                for (const field of FIELDS) {
                  if (values[field] === start[field]) {
                    methods.setValue(field, latest[field]);
                  }
                }
                setBase(error.latest);
              },
              onSuccess: (version) => {
                close();
                notify.success(`Campaign "${version.body.name}" updated!`);
              },
            },
          );
          return;
        }
        campaignCreation.mutate(
          {
            description: values.description === '' ? null : values.description,
            name: values.name,
          },
          {
            onSuccess: (created) => {
              close();
              notify.success(
                `Campaign "${values.name}" created! Turn on a book to share it with your players.`,
              );
              navigate(paths.accountCampaignDetail.getHref(created.id));
            },
          },
        );
      }}
      schema={campaignFormSchema}
      submitIcon={<UsersThreeIcon aria-hidden="true" weight="bold" />}
      submitLabel={isEdit ? 'Save' : 'Create campaign'}
      submitting={isPending}
      title={isEdit ? 'Edit campaign' : 'New campaign'}
      trigger={children}
    >
      {() => (
        <>
          {hasConflict && (
            <Callout.Root color="amber" role="alert">
              <Callout.Text>
                This campaign changed while you were editing it, maybe in
                another tab. Fields you left alone now show the latest version.
                Save again to apply your changes on top, or cancel to keep it as
                it is.
              </Callout.Text>
            </Callout.Root>
          )}
          <FormTextField
            helpText="Your players see this name. You can change it later."
            label="Name"
            name="name"
            placeholder="Heroes of the Sunken Road"
          />
          <FormTextArea
            helpText="An optional note about the campaign, shown to its players."
            label="Description"
            name="description"
            placeholder="A cursed village, a missing heir, and far too many goblins."
            resize="vertical"
          />
        </>
      )}
    </FormDialog>
  );
}

// the merge patch for what the user changed from where the edit started;
// fields they left alone stay out, so a change made elsewhere survives
function changedFields(
  values: CampaignFormValues,
  startedFrom: Campaign,
): CampaignUpdate {
  const start = toFormValues(startedFrom);
  return {
    ...(values.name !== start.name && { name: values.name }),
    ...(values.description !== start.description && {
      description: values.description === '' ? null : values.description,
    }),
  };
}

function toFormValues(campaign: Campaign): CampaignFormValues {
  return { description: campaign.description ?? '', name: campaign.name };
}
