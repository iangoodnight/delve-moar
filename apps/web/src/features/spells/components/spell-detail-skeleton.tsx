import type { ReactElement } from 'react';

import { Column, Row, Section } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/loading';

const DESC_PARAGRAPH_COUNT = 2;

export function SpellDetailSkeleton(): ReactElement {
  return (
    <Column aria-hidden="true">
      <Row align="end" gap="2" justify="between" wrap="wrap">
        <Skeleton height="5.7rem" width="30rem" />
        <Skeleton height="2.2rem" mb="2" width="13.4rem" />
      </Row>
      <Section size="1">
        <Column gap="1">
          <Skeleton
            height="calc(3rem - calc(var(--space-1) / 2)"
            width="12rem"
          />
          <Skeleton height="calc(16.2rem - calc(var(--space-1) / 2)" />
        </Column>
      </Section>
      <Section size="1">
        <Column gap="2">
          <Skeleton height="4.32rem" width="26rem" />
          {Array.from({ length: DESC_PARAGRAPH_COUNT }, (_, index) => (
            <Skeleton
              key={index}
              height="5.1rem"
              maxWidth="80ch"
              ml="4"
              mt={index === 0 ? '0' : '3'}
              width="calc(100% - var(--space-4))"
            />
          ))}
        </Column>
      </Section>
      <Skeleton height="1.6rem" width="80%" />
    </Column>
  );
}
