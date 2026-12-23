import type { components } from '@delvemoar/api-types';
import type { ReactElement } from 'react';

import { Markdown } from '@/components/markdown';
import { Box, Column, Section } from '@/components/ui/layout';
import { H2 } from '@/components/ui/typography';

type ActionEntry = components['schemas']['ActionEntry'];

interface ActionsBlockProps {
  readonly entries: readonly ActionEntry[];
  readonly title: string;
}

export function ActionsBlock({
  entries,
  title,
}: Readonly<ActionsBlockProps>): ReactElement | null {
  if (entries.length === 0) return null;
  return (
    <Section size="1">
      <Column gap="2">
        <H2>{title}</H2>
        {entries.map((entry) => (
          <Box
            key={entry.name}
            className="text-constraint"
            ml={{ initial: '0', sm: '4' }}
          >
            <Markdown>{`**${entry.name}.** ${entry.desc}`}</Markdown>
          </Box>
        ))}
      </Column>
    </Section>
  );
}
