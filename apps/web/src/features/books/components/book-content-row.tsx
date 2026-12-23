import { XIcon } from '@phosphor-icons/react';
import type { ComponentProps, ReactElement, Ref } from 'react';

import { Badge } from '@/components/ui/badge';
import { IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Box, Row } from '@/components/ui/layout';
import { RouterLink } from '@/components/ui/navigation';

import styles from './book-content-row.module.css';

export interface BookContentBadge {
  readonly color?: BadgeColor;
  readonly label: string;
}

export interface BookContentRowData {
  readonly badges: readonly BookContentBadge[];
  readonly href: string;
  readonly id: string;
  readonly key: string;
  readonly name: string;
}

type BadgeColor = NonNullable<ComponentProps<typeof Badge>['color']>;

type BookContentRowProps = Omit<BookContentRowData, 'id' | 'key'> & {
  readonly onRemove?: () => void;
  readonly removeRef?: Ref<HTMLButtonElement>;
};

export function BookContentRow({
  badges,
  href,
  name,
  onRemove,
  removeRef,
}: Readonly<BookContentRowProps>): ReactElement {
  return (
    <Card>
      <Row align="center" gap="3" justify="between">
        <Box flexGrow="1" minWidth="0">
          <RouterLink className={styles['name']} to={href} weight="medium">
            {name}
          </RouterLink>
        </Box>
        <Row align="center" flexShrink="0" gap="2">
          {badges.map((badge) => (
            <Badge
              key={badge.label}
              variant="soft"
              {...(badge.color !== undefined && { color: badge.color })}
            >
              {badge.label}
            </Badge>
          ))}
          {onRemove && (
            <IconButton
              aria-label={`Remove ${name} from this book`}
              color="red"
              onClick={onRemove}
              radius="large"
              ref={removeRef}
              variant="ghost"
            >
              <XIcon aria-hidden="true" />
            </IconButton>
          )}
        </Row>
      </Row>
    </Card>
  );
}
