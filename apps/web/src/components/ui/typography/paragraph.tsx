import type { TextProps as RadixTextProps } from '@radix-ui/themes';
import { Text as RadixText } from '@radix-ui/themes';
import type { ReactElement } from 'react';

import { classNames } from '@/utils/style/class-names';

export type ParagraphProps = Readonly<
  Omit<Extract<RadixTextProps, { as: 'p' }>, 'as'>
>;

export function Paragraph({
  className,
  ...rest
}: ParagraphProps): ReactElement {
  return (
    <RadixText
      as="p"
      className={classNames('paragraph', className)}
      size="3"
      {...rest}
    />
  );
}
