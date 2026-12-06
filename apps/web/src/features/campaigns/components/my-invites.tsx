import { CheckIcon } from '@phosphor-icons/react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Callout } from '@/components/ui/callout';
import { Column, Row } from '@/components/ui/layout';
import { H2, Text } from '@/components/ui/typography';
import { paths } from '@/config/paths';
import { notify } from '@/lib/notifications';

import type { MyCampaignInvite } from '../api/get-my-invites';
import { useMyInvites } from '../api/get-my-invites';
import { useAcceptInvite } from '../api/my-invites';

import listStyles from './campaign-list.module.css';
import { DeclineInviteDialog } from './decline-invite-dialog';

const HEADING_ID = 'my-invites-heading';
const EXPIRES_FORMAT = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
});

interface AcceptInviteButtonProps {
  readonly invite: MyCampaignInvite;
}

function AcceptInviteButton({ invite }: Readonly<AcceptInviteButtonProps>) {
  const navigate = useNavigate();
  const acceptInvite = useAcceptInvite();

  return (
    <Button
      aria-label={`Accept the invite to ${invite.campaignName}`}
      loading={acceptInvite.isPending}
      onClick={() => {
        // the row goes once the invites refetch, so act on the promise
        void acceptInvite.mutateAsync(invite).then(
          () => {
            notify.success(`You joined "${invite.campaignName}".`);
            void navigate(
              paths.accountCampaignDetail.getHref(invite.campaignId),
            );
          },
          () => undefined,
        );
      }}
    >
      <CheckIcon aria-hidden="true" weight="bold" /> Accept
    </Button>
  );
}

// invites waiting on the reader, above their campaigns; quiet when none are
export function MyInvites() {
  const { data, error, isError } = useMyInvites();
  const invites = data ?? [];

  if (isError) {
    return (
      <Callout.Root color="red" role="alert">
        <Callout.Text>
          Could not load your invites. {error.message}
        </Callout.Text>
      </Callout.Root>
    );
  }
  if (invites.length === 0) {
    return null;
  }
  return (
    <Column aria-labelledby={HEADING_ID} asChild gap="3">
      <section>
        <H2 id={HEADING_ID}>Invites</H2>
        <ul className={listStyles['list']}>
          {invites.map((invite) => (
            <li key={invite.id} className={listStyles['row']}>
              <Row align="center" gap="3" justify="between" wrap="wrap">
                <Column gap="1">
                  <Text weight="medium">{invite.campaignName}</Text>
                  <Text color="gray" size="2">
                    {invite.owner.username} invited you. Expires{' '}
                    {EXPIRES_FORMAT.format(new Date(invite.expiresAt))}.
                  </Text>
                </Column>
                <Row gap="2">
                  <AcceptInviteButton invite={invite} />
                  <DeclineInviteDialog invite={invite} />
                </Row>
              </Row>
            </li>
          ))}
        </ul>
      </section>
    </Column>
  );
}
