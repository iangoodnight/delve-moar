import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';

import { Head } from '@/components/seo/head';
import { Callout } from '@/components/ui/callout';
import { Box, Column, Row } from '@/components/ui/layout';
import { Spinner } from '@/components/ui/loading';
import { RouterLink } from '@/components/ui/navigation';
import { paths } from '@/config/paths';
import { getOwnedBooksQueryOptions } from '@/features/books/api';
import {
  CampaignBooks,
  CampaignOverview,
  CampaignPlayers,
} from '@/features/campaigns';
import { useCampaign } from '@/features/campaigns/api';
import { ApiError } from '@/lib/api-client';
import { useUser } from '@/lib/auth';

interface OwnerCampaignBooksProps {
  readonly campaignId: string;
}

// the picker offers the owner's own books; features can't import each other,
// so the route composes the books feature's query into the campaign's panel
function OwnerCampaignBooks({ campaignId }: Readonly<OwnerCampaignBooksProps>) {
  const { data } = useQuery(getOwnedBooksQueryOptions());
  return (
    <CampaignBooks
      campaignId={campaignId}
      manage={{ ownedBooks: data?.data }}
    />
  );
}

export default function AccountCampaignDetail() {
  const { campaignId } = useParams<{ campaignId: string }>();
  const safeId = campaignId ?? '';
  const user = useUser();

  const {
    data: campaign,
    error,
    isLoading,
    isError,
  } = useCampaign({ campaignId: safeId });
  const isNotFound = error instanceof ApiError && error.status === 404;

  return (
    <Column aria-busy={isLoading} gap="6" mb="8">
      <Head title={campaign?.body.name ?? 'Campaign'} />

      {isLoading && (
        <Row justify="center" py="6">
          <Spinner size="3" />
        </Row>
      )}

      {isError && isNotFound && (
        <Callout.Root color="amber" role="alert">
          <Callout.Text>Campaign not found.</Callout.Text>
        </Callout.Root>
      )}
      {isError && !isNotFound && (
        <Callout.Root color="red" role="alert">
          <Callout.Text>
            Could not load this campaign. {error.message}
          </Callout.Text>
        </Callout.Root>
      )}

      {campaign && (
        <>
          <CampaignOverview campaign={campaign} viewerHandle={user?.username} />
          {campaign.body.role === 'owner' ? (
            <OwnerCampaignBooks campaignId={campaign.body.id} />
          ) : (
            <CampaignBooks campaignId={campaign.body.id} />
          )}
          <CampaignPlayers
            campaignId={campaign.body.id}
            canManage={campaign.body.role === 'owner'}
          />
        </>
      )}

      <Box>
        <RouterLink to={paths.accountCampaigns.getHref()}>
          Back to campaigns
        </RouterLink>
      </Box>
    </Column>
  );
}
