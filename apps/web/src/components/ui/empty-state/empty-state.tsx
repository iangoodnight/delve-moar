import type { Icon } from '@phosphor-icons/react';
import type { ReactElement, ReactNode } from 'react';

import { Card } from '@/components/ui/card';
import { Box, Column } from '@/components/ui/layout';
import { Heading, Text } from '@/components/ui/typography';

interface EmptyStateProps {
  readonly action?: ReactNode;
  readonly description: ReactNode;
  readonly icon: Icon;
  readonly title: string;
}

export function EmptyState({
  action,
  description,
  icon: StateIcon,
  title,
}: Readonly<EmptyStateProps>): ReactElement {
  return (
    <Card size="4">
      <Column align="center" gap="3" py="6">
        <StateIcon aria-hidden="true" size={40} weight="thin" />
        <Heading as="h2" size="4">
          {title}
        </Heading>
        <Text align="center" color="gray" size="2">
          {description}
        </Text>
        {action !== undefined && <Box mt="2">{action}</Box>}
      </Column>
    </Card>
  );
}
