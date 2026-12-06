import { UserPlusIcon } from '@phosphor-icons/react';

import { FormButton } from '@/components/ui/button';
import { Form, FormTextField } from '@/components/ui/form';
import { ApiError, getApiErrorMessage } from '@/lib/api-client';
import { notify } from '@/lib/notifications';

import { useInvitePlayer } from '../api/campaign-invites';
import { invitePlayerSchema } from '../schemas';

import styles from './invite-player-form.module.css';

// the api's refusals, in the field's own words
function refusalMessage(error: unknown, handle: string): string {
  if (!(error instanceof ApiError)) {
    return getApiErrorMessage(error);
  }
  switch (error.errorCode) {
    case 'RESOURCE_NOT_FOUND':
      return `No one has the username ${handle}.`;
    case 'CANNOT_INVITE_SELF':
      return "That's your own username. Invite your players by theirs.";
    case 'ALREADY_MEMBER':
      return `${handle} is already a player in this campaign.`;
    case 'ALREADY_INVITED':
      return `${handle} already has an invite waiting.`;
    case 'RATE_LIMITED':
      return 'Too many invites at once. Wait a moment and try again.';
    default:
      return getApiErrorMessage(error);
  }
}

interface InvitePlayerFormProps {
  readonly campaignId: string;
}

export function InvitePlayerForm({
  campaignId,
}: Readonly<InvitePlayerFormProps>) {
  const invitePlayer = useInvitePlayer();

  return (
    <Form
      className={styles['form']}
      defaultValues={{ handle: '' }}
      onSubmit={async ({ handle }, methods) => {
        try {
          await invitePlayer.mutateAsync({ campaignId, handle });
        } catch (error) {
          methods.setError('handle', {
            message: refusalMessage(error, handle),
          });
          return;
        }
        methods.reset();
        // nothing tells the player yet, so the DM is the one to say so
        notify.success(
          `Invited ${handle}. They'll find the invite on their Campaigns page.`,
        );
      }}
      schema={invitePlayerSchema}
    >
      {() => (
        <>
          <div className={styles['field']}>
            <FormTextField
              autoCapitalize="none"
              autoComplete="off"
              helpText="Ask your player for the username they sign in with."
              label="Invite a player by username"
              name="handle"
              spellCheck={false}
            />
          </div>
          <FormButton
            className={styles['submit']}
            icon={<UserPlusIcon aria-hidden="true" weight="bold" />}
            loading={invitePlayer.isPending}
            size="2"
            type="submit"
          >
            Invite
          </FormButton>
        </>
      )}
    </Form>
  );
}
