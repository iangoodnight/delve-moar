import { PlusIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useRef } from 'react';

import { AddCard } from '@/components/ui/add-card';
import { Button } from '@/components/ui/button';
import { Callout } from '@/components/ui/callout';
import { Column, Grid, Row } from '@/components/ui/layout';
import { H1, Text } from '@/components/ui/typography';

import { getCampaignsQueryOptions } from '../api/get-campaigns';

import { CampaignCard } from './campaign-card';
import { CampaignCardSkeleton } from './campaign-card-skeleton';
import { CampaignFormDialog } from './campaign-form-dialog';
import { CampaignsEmptyState } from './campaigns-empty-state';
import { MyInvites } from './my-invites';

const GRID_COLUMNS = { initial: '1', xs: '2', md: '3' } as const;
const SKELETON_COUNT = 3;

export function MyCampaigns(): ReactElement {
  const { data, error, isError, isLoading } = useQuery(
    getCampaignsQueryOptions(),
  );
  const campaigns = data?.data ?? [];
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <Column gap="4">
      <Row align="center" gap="3" justify="between" wrap="wrap">
        <H1 ref={heading} tabIndex={-1}>
          Campaigns
        </H1>
        <CampaignFormDialog>
          <Button size="3">
            <PlusIcon aria-hidden="true" weight="bold" />
            New campaign
          </Button>
        </CampaignFormDialog>
      </Row>
      <Text color="gray" size="2">
        Campaigns you run or play in. Turn on your books in a campaign to share
        them with its players.
      </Text>

      <MyInvites fallbackRef={heading} />

      {isLoading && (
        <Grid aria-busy="true" columns={GRID_COLUMNS} gap="4">
          {Array.from({ length: SKELETON_COUNT }, (_, index) => (
            <CampaignCardSkeleton key={index} />
          ))}
        </Grid>
      )}

      {isError && (
        <Callout.Root color="red" role="alert">
          <Callout.Text>
            Could not load your campaigns. {error.message}
          </Callout.Text>
        </Callout.Root>
      )}

      {!isLoading && !isError && campaigns.length === 0 && (
        <CampaignsEmptyState />
      )}

      {campaigns.length > 0 && (
        <Grid columns={GRID_COLUMNS} gap="4">
          {campaigns.map((campaign) => (
            <CampaignCard key={campaign.id} campaign={campaign} />
          ))}
          <CampaignFormDialog>
            <AddCard label="New campaign" />
          </CampaignFormDialog>
        </Grid>
      )}
    </Column>
  );
}
