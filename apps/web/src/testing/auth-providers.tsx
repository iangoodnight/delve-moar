import type { QueryClient } from '@tanstack/react-query';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
import { useState } from 'react';

import { AuthProvider } from '@/lib/auth';

import { createTestQueryClient } from './setup';

interface TestAuthProvidersProps {
  readonly children: ReactNode;
  readonly queryClient?: QueryClient;
}

// anonymous by default: with no session cookie the provider settles as
// signed out without a request
export function TestAuthProviders({
  children,
  queryClient,
}: Readonly<TestAuthProvidersProps>): ReactElement {
  const [client] = useState(() => queryClient ?? createTestQueryClient());
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}
