import type { FlexProps } from '@radix-ui/themes';
import { Flex } from '@radix-ui/themes';
import type { ReactElement } from 'react';

export type ColumnProps = Omit<FlexProps, 'direction'>;

export function Column(props: Readonly<ColumnProps>): ReactElement {
  return <Flex {...props} direction="column" />;
}
