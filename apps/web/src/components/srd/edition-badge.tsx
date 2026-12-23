import type { ReactElement } from 'react';

import { Badge } from '@/components/ui/badge';
import { VisuallyHidden } from '@/components/ui/utils';
import type { Edition } from '@/constants/editions';
import { getEditionOption } from '@/constants/editions';

interface EditionBadgeProps {
  readonly edition: Edition | null;
}

// homebrew carries no edition, so it gets no badge
export function EditionBadge({
  edition,
}: Readonly<EditionBadgeProps>): ReactElement | null {
  const option = getEditionOption(edition);
  if (option === undefined) return null;
  return (
    <Badge color={option.badgeColor} variant="soft">
      {option.label}
      <VisuallyHidden> rules</VisuallyHidden>
    </Badge>
  );
}
