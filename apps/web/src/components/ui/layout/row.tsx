import type { FlexProps } from '@radix-ui/themes';
import { Flex } from '@radix-ui/themes';
import type { ReactElement } from 'react';

export type RowProps = Omit<FlexProps, 'direction'>;

export function Row(props: Readonly<RowProps>): ReactElement {
  // nine times out of ten we use it centered, so set it as a default
  return <Flex align="center" {...props} direction="row" />;
}
