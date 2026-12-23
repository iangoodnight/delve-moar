import { useHoverPrefetch } from '@goodnight-dev/react-hooks';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactElement } from 'react';

import { Card } from '@/components/ui/card';
import { Column, Row } from '@/components/ui/layout';
import { RouterLink } from '@/components/ui/navigation';
import { Text } from '@/components/ui/typography';
import { paths } from '@/config/paths';

import { prefetchCampaign } from '../api/get-campaign';
import type { CampaignSummary } from '../api/get-campaigns';

import styles from './campaign-card.module.css';
import { RoleBadge } from './role-badge';

const UPDATED_FORMAT = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
});

interface CampaignCardProps {
  readonly campaign: CampaignSummary;
}

// a doorway: editing, deleting, and books live on the campaign's own page
export function CampaignCard({
  campaign,
}: Readonly<CampaignCardProps>): ReactElement {
  const queryClient = useQueryClient();
  const hover = useHoverPrefetch(() => {
    prefetchCampaign(queryClient, campaign.id);
  });

  return (
    <Card className={styles['card']} size="3">
      <Column gap="2" height="100%">
        <Row align="start" gap="2" justify="between">
          <RouterLink
            className={styles['name-link']}
            size="4"
            to={paths.accountCampaignDetail.getHref(campaign.id)}
            weight="medium"
            {...hover}
          >
            {campaign.name}
          </RouterLink>
          <RoleBadge role={campaign.role} />
        </Row>

        {campaign.role === 'member' && (
          <Text color="gray" size="2">
            Run by {campaign.owner.username}
          </Text>
        )}

        {campaign.description !== null && campaign.description !== '' && (
          <Text className={styles['description']} color="gray" size="2">
            {campaign.description}
          </Text>
        )}

        <Row mt="auto" pt="2">
          <Text color="gray" size="1">
            Updated {UPDATED_FORMAT.format(new Date(campaign.updatedAt))}
          </Text>
        </Row>
      </Column>
    </Card>
  );
}
