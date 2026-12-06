import type { Icon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';

import { Card } from '@/components/ui/card';
import { Box, Column } from '@/components/ui/layout';
import { Heading, Text } from '@/components/ui/typography';

interface EmptyStateProps {
  readonly icon: Icon;
  readonly title: string;
  readonly description: ReactNode;
  readonly action?: ReactNode;
}

export function EmptyState({
  icon: StateIcon,
  title,
  description,
  action,
}: Readonly<EmptyStateProps>) {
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
