import type { ReactElement } from 'react';

import { Column } from '@/components/ui/layout';
import {
  Code,
  Em,
  H2,
  Label,
  Paragraph,
  Text,
} from '@/components/ui/typography';

export function PairingExample(): ReactElement {
  return (
    <article
      style={{
        background: 'var(--gray-1)',
        border: '1px solid var(--gray-5)',
        borderRadius: '12px',
        maxWidth: '608px',
        padding: '32px 36px',
      }}
    >
      <Column gap="2">
        <Label
          as="span"
          color="indigo"
          size="1"
          style={{ letterSpacing: '0.18em', textTransform: 'uppercase' }}
        >
          SRD 5.1 / Spell
        </Label>
        <H2>Fireball</H2>
        <Text as="div" color="gray" mb="3">
          <Em>3rd-level evocation</Em>
        </Text>
        <Paragraph>
          A bright streak flashes from your pointing finger to a point you
          choose within range and then blossoms with a low roar into an
          explosion of flame. Each creature in a 20-foot-radius sphere centered
          on that point must make a <Code>DEX save</Code> or take{' '}
          <Code>8d6</Code> fire damage on a failed save, or half as much on a
          successful one.
        </Paragraph>
        <pre
          style={{
            background: 'var(--gray-3)',
            borderRadius: '8px',
            fontFamily: 'var(--font-mono)',
            fontSize: '14px',
            lineHeight: 'var(--line-height-mono)',
            margin: '12px 0 0',
            overflowX: 'auto',
            padding: '14px 16px',
          }}
        >
          {`components:   V, S, M (a tiny ball of bat guano and sulfur)
castingTime:  1 action
range:        150 feet
duration:     instantaneous`}
        </pre>
      </Column>
    </article>
  );
}
