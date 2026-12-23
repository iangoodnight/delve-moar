import { usePrevious } from '@goodnight-dev/react-hooks';
import { UserPlusIcon } from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';
import { useFormContext } from 'react-hook-form';

import { FormButton } from '@/components/ui/button';
import { Form, FormTextField } from '@/components/ui/form';
import { ApiError, getApiErrorMessage } from '@/lib/api-client';
import { notify } from '@/lib/notifications';

import { useInvitePlayer } from '../api/campaign-invites';
import { getCampaignInvitesQueryOptions } from '../api/get-campaign-invites';
import { getCampaignMembersQueryOptions } from '../api/get-campaign-members';
import type { InvitePlayerValues } from '../schemas';
import { invitePlayerSchema } from '../schemas';

import styles from './invite-player-form.module.css';

interface ClearStaleRefusalProps {
  readonly campaignId: string;
  readonly onStale: () => void;
  readonly refusal: RosterRefusal;
}

interface InvitePlayerFormProps {
  readonly campaignId: string;
}

// a refusal about who is invited or playing, which the lists below the
// field can later contradict
interface RosterRefusal {
  readonly code: 'ALREADY_INVITED' | 'ALREADY_MEMBER';
  readonly handle: string;
  readonly message: string;
}

export function InvitePlayerForm({
  campaignId,
}: Readonly<InvitePlayerFormProps>): ReactElement {
  const invitePlayer = useInvitePlayer();
  const queryClient = useQueryClient();
  const [refusal, setRefusal] = useState<RosterRefusal | null>(null);

  return (
    <Form
      className={styles['form']}
      defaultValues={{ handle: '' }}
      onSubmit={async ({ handle }, methods) => {
        try {
          await invitePlayer.mutateAsync({ campaignId, handle });
        } catch (error) {
          const message = refusalMessage(error, handle);
          methods.setError('handle', { message });
          const stale = rosterRefusal(error, handle, message);
          if (stale !== null) {
            // the refusal knows of an invite or a player this page may not
            // show yet, so bring that list up to date
            queryClient.invalidateQueries({
              queryKey:
                stale.code === 'ALREADY_INVITED'
                  ? getCampaignInvitesQueryOptions(campaignId).queryKey
                  : getCampaignMembersQueryOptions(campaignId).queryKey,
            });
          }
          setRefusal(stale);
          return;
        }
        setRefusal(null);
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
          {refusal !== null && (
            <ClearStaleRefusal
              // a different refusal starts its watch over
              key={`${refusal.code} ${refusal.handle}`}
              campaignId={campaignId}
              onStale={() => {
                setRefusal(null);
              }}
              refusal={refusal}
            />
          )}
        </>
      )}
    </Form>
  );
}

// once the lists stop bearing the refusal out (that invite revoked, that
// player removed), its error goes with it
function ClearStaleRefusal({
  campaignId,
  onStale,
  refusal,
}: Readonly<ClearStaleRefusalProps>) {
  const { clearErrors, getFieldState } = useFormContext<InvitePlayerValues>();
  const { data: invites } = useQuery(
    getCampaignInvitesQueryOptions(campaignId),
  );
  const { data: members } = useQuery(
    getCampaignMembersQueryOptions(campaignId),
  );
  const listed =
    refusal.code === 'ALREADY_INVITED'
      ? invites?.some(({ invitee }) => invitee.username === refusal.handle)
      : members?.some(({ user }) => user.username === refusal.handle);
  const wasListed = usePrevious(listed === true);

  useEffect(() => {
    if (wasListed !== true || listed === true) {
      return;
    }
    // the field may show a newer error by now; only this one is stale
    if (getFieldState('handle').error?.message === refusal.message) {
      clearErrors('handle');
    }
    onStale();
  }, [clearErrors, getFieldState, listed, onStale, refusal, wasListed]);

  return null;
}

// the API's refusals, in the field's own words
function refusalMessage(error: unknown, handle: string): string {
  if (!(error instanceof ApiError)) {
    return getApiErrorMessage(error);
  }
  switch (error.errorCode) {
    case 'ALREADY_INVITED': {
      return `${handle} already has an invite waiting.`;
    }
    case 'ALREADY_MEMBER': {
      return `${handle} is already a player in this campaign.`;
    }
    case 'CANNOT_INVITE_SELF': {
      return "That's your own username. Invite your players by theirs.";
    }
    case 'RATE_LIMITED': {
      return 'Too many invites at once. Wait a moment and try again.';
    }
    case 'RESOURCE_NOT_FOUND': {
      return `No one has the username ${handle}.`;
    }
    default: {
      return getApiErrorMessage(error);
    }
  }
}

function rosterRefusal(
  error: unknown,
  handle: string,
  message: string,
): RosterRefusal | null {
  if (!(error instanceof ApiError)) {
    return null;
  }
  const code = error.errorCode;
  return code === 'ALREADY_INVITED' || code === 'ALREADY_MEMBER'
    ? { code, handle, message }
    : null;
}
