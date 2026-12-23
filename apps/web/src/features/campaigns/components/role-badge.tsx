import type { ReactElement } from 'react';

import { Badge } from '@/components/ui/badge';

import type { CampaignSummary } from '../api/get-campaigns';

interface RoleBadgeProps {
  readonly role: CampaignSummary['role'];
}

// owner and member are the API's words; at the table it's the DM and players
export function RoleBadge({ role }: Readonly<RoleBadgeProps>): ReactElement {
  return role === 'owner' ? (
    <Badge variant="soft">DM</Badge>
  ) : (
    <Badge color="gray" variant="soft">
      Player
    </Badge>
  );
}
