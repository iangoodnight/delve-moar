import { useId } from 'react';

import { Column } from '@/components/ui/layout';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Label } from '@/components/ui/typography';
import { type Edition, EDITIONS, parseEdition } from '@/constants/editions';

import styles from './edition-toggle.module.css';

interface EditionToggleProps {
  readonly value: Edition;
  readonly onChange: (edition: Edition) => void;
  // a visible label, as in a filter row; hidden below sm
  readonly label?: string;
}

export function EditionToggle({
  value,
  onChange,
  label,
}: Readonly<EditionToggleProps>) {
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
