import { PlusIcon } from '@phosphor-icons/react';
import type { ComponentPropsWithRef, ReactElement } from 'react';

import { Column } from '@/components/ui/layout';
import { Text } from '@/components/ui/typography';
import { classNames } from '@/utils/style/class-names';

import styles from './add-card.module.css';

interface AddCardProps extends ComponentPropsWithRef<'button'> {
  readonly label: string;
}

// spreads props and ref onto the button so it can be a dialog trigger
export function AddCard({
  className,
  label,
  ...props
}: Readonly<AddCardProps>): ReactElement {
  return (
    <button
      className={classNames(styles['add-card'], className)}
      type="button"
      {...props}
    >
      <Column align="center" gap="2">
        <PlusIcon aria-hidden="true" size={24} weight="bold" />
        <Text size="2">{label}</Text>
      </Column>
    </button>
  );
}
