import type { CSSProperties, ReactElement, ReactNode } from 'react';

import { Column, Row } from '@/components/ui/layout';
import { Label } from '@/components/ui/typography';

interface SpecimenBlockProps {
  readonly children: ReactNode;
  readonly label: string;
  readonly meta?: string;
  readonly style?: CSSProperties;
}

export function SpecimenBlock({
  children,
  label,
  meta,
  style,
}: Readonly<SpecimenBlockProps>): ReactElement {
  return (
    <Column
      asChild
      gap="3"
      py="4"
      style={{
        borderBottom: '1px solid var(--gray-4)',
        ...style,
      }}
    >
      <section>
        <Row align="baseline" asChild justify="between">
          <header>
            <Label
              as="span"
              color="gray"
              size="1"
              style={{
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
              }}
            >
              {label}
            </Label>
            {meta ? (
              <Label
                as="span"
                color="gray"
                size="1"
                style={{ letterSpacing: '0.04em' }}
              >
                {meta}
              </Label>
            ) : null}
          </header>
        </Row>
        <div>{children}</div>
      </section>
    </Column>
  );
}
