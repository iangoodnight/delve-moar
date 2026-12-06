import { Badge } from '@/components/ui/badge';

import type { CampaignSummary } from '../api/get-campaigns';

interface RoleBadgeProps {
  readonly role: CampaignSummary['role'];
}

// owner and member are the api's words; at the table it's the DM and players
export function RoleBadge({ role }: Readonly<RoleBadgeProps>) {
  return role === 'owner' ? (
    <Badge variant="soft">DM</Badge>
  ) : (
    <Badge color="gray" variant="soft">
      Player
    </Badge>
  );
}
