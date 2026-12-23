import type { ReactElement, ReactNode } from 'react';

import { Callout } from '@/components/ui/callout';

interface StatusCalloutProps {
  readonly children: ReactNode;
}

// a green note that something went through, read out as a status
export function StatusCallout({
  children,
}: Readonly<StatusCalloutProps>): ReactElement {
  return (
    /* eslint-disable-next-line jsx-a11y/prefer-tag-over-role -- an <output>
       carries this role, but it holds only phrasing content, and
       Callout.Text renders a <p> */
    <Callout.Root color="green" role="status">
      <Callout.Text>{children}</Callout.Text>
    </Callout.Root>
  );
}
