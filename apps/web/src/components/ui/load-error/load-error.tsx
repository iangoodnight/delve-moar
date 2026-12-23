import { HttpStatus } from '@goodnight-dev/http';
import type { ReactElement } from 'react';

import { Callout } from '@/components/ui/callout';
import { ApiError } from '@/lib/api-client';

interface LoadErrorProps {
  readonly error: Error;
  // the sentence for any other failure, shown before the error's message
  readonly failed: string;
  // the sentence for a record that is not there
  readonly notFound: string;
}

// a page's failed load: a missing record in amber, any other failure in red
export function LoadError({
  error,
  failed,
  notFound,
}: Readonly<LoadErrorProps>): ReactElement {
  return error instanceof ApiError && error.status === HttpStatus.NOT_FOUND ? (
    <Callout.Root color="amber" role="alert">
      <Callout.Text>{notFound}</Callout.Text>
    </Callout.Root>
  ) : (
    <Callout.Root color="red" role="alert">
      <Callout.Text>
        {failed} {error.message}
      </Callout.Text>
    </Callout.Root>
  );
}
