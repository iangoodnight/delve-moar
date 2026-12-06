import { useQuery } from '@tanstack/react-query';

import { Callout } from '@/components/ui/callout';
import { Column } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/loading';
import { H2, Text } from '@/components/ui/typography';

import { getCampaignMembersQueryOptions } from '../api/get-campaign-members';

import listStyles from './campaign-list.module.css';

const HEADING_ID = 'campaign-players-heading';

const JOINED_FORMAT = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
});

interface CampaignPlayersProps {
  readonly campaignId: string;
}

// read-only for now: inviting and removing players come with the invite flow
export function CampaignPlayers({
  campaignId,
}: Readonly<CampaignPlayersProps>) {
  const { data, error, isLoading, isError } = useQuery(
    getCampaignMembersQueryOptions(campaignId),
  );
  const members = data ?? [];
  const isReady = !isLoading && !isError;

  return (
    <Column aria-labelledby={HEADING_ID} asChild gap="3">
      <section>
        <H2 id={HEADING_ID}>Players</H2>

        {isLoading && (
          <Column aria-busy="true" gap="2">
            <Skeleton height="2rem" width="30%" />
            <Skeleton height="2rem" width="25%" />
          </Column>
        )}

        {isError && (
          <Callout.Root color="red" role="alert">
            <Callout.Text>
              Could not load this campaign&apos;s players. {error.message}
            </Callout.Text>
          </Callout.Root>
        )}

        {isReady && members.length === 0 && (
          <Text size="2">No players have joined yet.</Text>
        )}

        {members.length > 0 && (
          <ul className={listStyles['list']}>
            {members.map(({ user, joinedAt }) => (
              <li key={user.username} className={listStyles['row']}>
                <Text weight="medium">{user.username}</Text>
                <Text color="gray" size="2">
                  Joined {JOINED_FORMAT.format(new Date(joinedAt))}
                </Text>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Column>
  );
}
