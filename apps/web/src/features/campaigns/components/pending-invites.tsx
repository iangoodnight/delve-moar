import { useRemovalFocus } from '@goodnight-dev/react-hooks';
import { useQuery } from '@tanstack/react-query';
import type { ReactElement, RefObject } from 'react';

import { Callout } from '@/components/ui/callout';
import { Column, Row } from '@/components/ui/layout';
import { H3, Text } from '@/components/ui/typography';

import { getCampaignInvitesQueryOptions } from '../api/get-campaign-invites';

import listStyles from './campaign-list.module.css';
import { RevokeInviteDialog } from './revoke-invite-dialog';

const HEADING_ID = 'pending-invites-heading';
const EXPIRES_FORMAT = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
});

interface PendingInvitesProps {
  readonly campaignId: string;
  // takes focus once the last invite is revoked, since the list goes with it
  readonly fallbackRef: RefObject<HTMLElement | null>;
}

// the DM's view of who has an invite waiting; quiet until someone does
export function PendingInvites({
  campaignId,
  fallbackRef,
}: Readonly<PendingInvitesProps>): ReactElement | null {
  const {
    data: invites = [],
    error,
    isError,
  } = useQuery(getCampaignInvitesQueryOptions(campaignId));
  const focus = useRemovalFocus(
    invites.map(({ id }) => id),
    fallbackRef,
  );

  if (isError) {
    return (
      <Callout.Root color="red" role="alert">
        <Callout.Text>
          Could not load the pending invites. {error.message}
        </Callout.Text>
      </Callout.Root>
    );
  }
  if (invites.length === 0) {
    return null;
  }
  return (
    <Column gap="2">
      <H3 id={HEADING_ID}>Invited</H3>
      <ul aria-labelledby={HEADING_ID} className={listStyles['list']}>
        {invites.map((invite) => (
          <li key={invite.id} className={listStyles['row']}>
            <Row align="center" gap="3" justify="between">
              <Column gap="1">
                <Text weight="medium">{invite.invitee.username}</Text>
                <Text color="gray" size="2">
                  Expires {EXPIRES_FORMAT.format(new Date(invite.expiresAt))}
                </Text>
              </Column>
              <RevokeInviteDialog
                campaignId={campaignId}
                invite={invite}
                onConfirm={() => {
                  focus.removing(invite.id);
                }}
                triggerRef={focus.target(invite.id)}
              />
            </Row>
          </li>
        ))}
      </ul>
    </Column>
  );
}
