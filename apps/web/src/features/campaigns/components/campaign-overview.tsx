import { PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import type { ReactElement } from 'react';

import { Button } from '@/components/ui/button';
import { Column, Row } from '@/components/ui/layout';
import { H1, Text } from '@/components/ui/typography';

import type { CampaignVersion } from '../api/get-campaign';

import { CampaignFormDialog } from './campaign-form-dialog';
import { DeleteCampaignDialog } from './delete-campaign-dialog';
import { LeaveCampaignDialog } from './leave-campaign-dialog';
import { RoleBadge } from './role-badge';

interface CampaignOverviewProps {
  readonly campaign: CampaignVersion;
  // who is reading: a player leaves under their own handle
  readonly viewerHandle?: string | undefined;
}

export function CampaignOverview({
  campaign: version,
  viewerHandle,
}: Readonly<CampaignOverviewProps>): ReactElement {
  const campaign = version.body;
  const isOwner = campaign.role === 'owner';

  return (
    <Column gap="3">
      <Row align="center" gap="3" justify="between" wrap="wrap">
        <H1>{campaign.name}</H1>
        {isOwner && (
          <Row gap="3" wrap="wrap">
            <CampaignFormDialog campaign={version}>
              <Button variant="soft">
                <PencilSimpleIcon aria-hidden="true" /> Edit
              </Button>
            </CampaignFormDialog>
            <DeleteCampaignDialog
              campaignId={campaign.id}
              campaignName={campaign.name}
            >
              <Button color="red" variant="soft">
                <TrashIcon aria-hidden="true" /> Delete
              </Button>
            </DeleteCampaignDialog>
          </Row>
        )}
        {!isOwner && viewerHandle !== undefined && (
          <LeaveCampaignDialog
            campaignId={campaign.id}
            campaignName={campaign.name}
            handle={viewerHandle}
          />
        )}
      </Row>

      <Row align="center" gap="2" wrap="wrap">
        <RoleBadge role={campaign.role} />
        <Text color="gray" size="2">
          {isOwner
            ? 'You run this campaign.'
            : `Run by ${campaign.owner.username}.`}{' '}
          {countOf(campaign.memberCount, 'player')},{' '}
          {countOf(campaign.bookCount, 'book')}.
        </Text>
      </Row>

      {campaign.description !== null && campaign.description !== '' && (
        <Text color="gray">{campaign.description}</Text>
      )}
    </Column>
  );
}

function countOf(count: number, noun: string): string {
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`;
}
