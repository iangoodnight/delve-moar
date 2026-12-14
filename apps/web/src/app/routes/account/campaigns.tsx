import { Head } from '@/components/seo/head';
import { MyCampaigns } from '@/features/campaigns';

export default function AccountCampaigns() {
  return (
    <>
      <Head description="Campaigns you run or play in." title="Campaigns" />
      <MyCampaigns />
    </>
  );
}
