import type { ReactElement } from 'react';
import { useId } from 'react';

import { Column } from '@/components/ui/layout';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Label } from '@/components/ui/typography';
import type { Edition } from '@/constants/editions';
import { EDITIONS, parseEdition } from '@/constants/editions';

import styles from './edition-toggle.module.css';

interface EditionToggleProps {
  // a visible label, as in a filter row; hidden below md
  readonly label?: string;
  readonly onChange: (edition: Edition) => void;
  readonly value: Edition;
}

export function EditionToggle({
  label,
  onChange,
  value,
}: Readonly<EditionToggleProps>): ReactElement {
  const labelId = useId();

  const control = (
    <SegmentedControl.Root
      {...(label === undefined
        ? { 'aria-label': 'Rules edition' }
        : { 'aria-labelledby': labelId })}
      onValueChange={(next) => {
        const edition = parseEdition(next);
        if (edition !== undefined) onChange(edition);
      }}
      value={value}
    >
      {EDITIONS.map((option) => (
        <SegmentedControl.Item
          key={option.value}
          title={option.description}
          value={option.value}
        >
          {option.label}
        </SegmentedControl.Item>
      ))}
    </SegmentedControl.Root>
  );

  if (label === undefined) return control;

  return (
    <Column gap="1">
      <Label as="span" className={styles['label']} id={labelId}>
        {label}
      </Label>
      {control}
    </Column>
  );
}
