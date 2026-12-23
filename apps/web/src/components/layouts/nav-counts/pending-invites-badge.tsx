import { VisuallyHidden } from '@radix-ui/themes';
import type { ReactElement } from 'react';

import { Badge } from '@/components/ui/badge';

import { pendingInvitesText } from './nav-counts';

interface PendingInvitesBadgeProps {
  readonly count: number;
}

// a number to see after a link's text, and words for the link's name
export function PendingInvitesBadge({
  count,
}: Readonly<PendingInvitesBadgeProps>): ReactElement | null {
  if (count === 0) {
    return null;
  }
  return (
    <>
      <Badge aria-hidden="true" radius="full" size="1" variant="solid">
        {count}
      </Badge>
      <VisuallyHidden>({pendingInvitesText(count)})</VisuallyHidden>
    </>
  );
}
