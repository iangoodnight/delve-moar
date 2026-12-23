import type { CSSProperties, ReactElement, ReactNode } from 'react';

import { Column, Container } from '@/components/ui/layout';
import { Label } from '@/components/ui/typography';

interface BookPageProps {
  readonly background?: CSSProperties['background'];
  readonly children: ReactNode;
  readonly eyebrow?: string;
  readonly folio?: string;
}

export function BookPage({
  background = 'var(--gray-1)',
  children,
  eyebrow,
  folio,
}: Readonly<BookPageProps>): ReactElement {
  return (
    <div
      style={{
        background: 'var(--gray-2)',
        minHeight: '100vh',
        padding: '48px 24px',
      }}
    >
      <Container size="2">
        <div
          style={{
            background,
            border: '1px solid var(--gray-4)',
            borderRadius: '4px',
            boxShadow: '0 4px 24px rgba(0, 0, 0, 0.04)',
            padding: '72px 80px',
          }}
        >
          <Column gap="7">
            {eyebrow ? (
              <Label
                as="span"
                color="gray"
                size="1"
                style={{
                  letterSpacing: '0.18em',
                  textTransform: 'uppercase',
                }}
              >
                {eyebrow}
              </Label>
            ) : null}
            {children}
            {folio ? (
              <Label
                align="center"
                as="span"
                color="gray"
                size="1"
                style={{
                  borderTop: '1px solid var(--gray-4)',
                  letterSpacing: '0.18em',
                  marginTop: '24px',
                  paddingTop: '24px',
                }}
              >
                {folio}
              </Label>
            ) : null}
          </Column>
        </div>
      </Container>
    </div>
  );
}
