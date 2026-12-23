import { useRemovalFocus } from '@goodnight-dev/react-hooks';
import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useRef } from 'react';

import { Callout } from '@/components/ui/callout';
import { Column, Row } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/loading';
import { H2, Text } from '@/components/ui/typography';

import { getCampaignMembersQueryOptions } from '../api/get-campaign-members';

import listStyles from './campaign-list.module.css';
import { InvitePlayerForm } from './invite-player-form';
import { PendingInvites } from './pending-invites';
import { RemovePlayerDialog } from './remove-player-dialog';

const HEADING_ID = 'campaign-players-heading';

const JOINED_FORMAT = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
});

interface CampaignPlayersProps {
  readonly campaignId: string;
  // the DM's controls: invite, remove, and the invites still waiting
  readonly canManage?: boolean;
}

interface PlayersStatusProps {
  readonly error: Error | null;
  readonly isEmpty: boolean;
  readonly isLoading: boolean;
}

export function CampaignPlayers({
  campaignId,
  canManage = false,
}: Readonly<CampaignPlayersProps>): ReactElement {
  const {
    data: members = [],
    error,
    isLoading,
  } = useQuery(getCampaignMembersQueryOptions(campaignId));
  // takes focus when a removal leaves no row in either list to move to
  const heading = useRef<HTMLHeadingElement>(null);
  const focus = useRemovalFocus(
    members.map(({ user }) => user.username),
    heading,
  );

  return (
    <Column aria-labelledby={HEADING_ID} asChild gap="3">
      <section>
        <H2 id={HEADING_ID} ref={heading} tabIndex={-1}>
          Players
        </H2>

        {canManage && <InvitePlayerForm campaignId={campaignId} />}

        <PlayersStatus
          error={error}
          isEmpty={members.length === 0}
          isLoading={isLoading}
        />

        {members.length > 0 && (
          <ul className={listStyles['list']}>
            {members.map(({ joinedAt, user }) => (
              <li key={user.username} className={listStyles['row']}>
                <Row align="center" gap="3" justify="between">
                  <Column gap="1">
                    <Text weight="medium">{user.username}</Text>
                    <Text color="gray" size="2">
                      Joined {JOINED_FORMAT.format(new Date(joinedAt))}
                    </Text>
                  </Column>
                  {canManage && (
                    <RemovePlayerDialog
                      campaignId={campaignId}
                      handle={user.username}
                      onConfirm={() => {
                        focus.removing(user.username);
                      }}
                      triggerRef={focus.target(user.username)}
                    />
                  )}
                </Row>
              </li>
            ))}
          </ul>
        )}

        {canManage && (
          <PendingInvites campaignId={campaignId} fallbackRef={heading} />
        )}
      </section>
    </Column>
  );
}

// what shows in place of players: skeleton rows, the error, or that no one
// has joined yet
function PlayersStatus({
  error,
  isEmpty,
  isLoading,
}: Readonly<PlayersStatusProps>) {
  return (
    <>
      {isLoading && (
        <Column aria-busy="true" gap="2">
          <Skeleton height="2rem" width="30%" />
          <Skeleton height="2rem" width="25%" />
        </Column>
      )}
      {error !== null && (
        <Callout.Root color="red" role="alert">
          <Callout.Text>
            Could not load this campaign&apos;s players. {error.message}
          </Callout.Text>
        </Callout.Root>
      )}
      {!isLoading && error === null && isEmpty && (
        <Text size="2">No players have joined yet.</Text>
      )}
    </>
  );
}
