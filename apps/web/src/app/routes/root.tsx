import { Outlet } from 'react-router-dom';

import { NavCountsContext } from '@/components/layouts/nav-counts';
import { RootLayout } from '@/components/layouts/root-layout';
import { useMyInvites } from '@/features/campaigns/api';
import { useAuth } from '@/lib/auth';

export function ErrorBoundary() {
  return (
    <RootLayout>
      <h1>Something went wrong.</h1>
    </RootLayout>
  );
}

export default function AppRoot() {
  const { status } = useAuth();
  // the navs can't reach the campaigns feature, so the root counts for them
  const { data: invites } = useMyInvites({
    queryConfig: { enabled: status === 'authenticated' },
  });

  return (
    <NavCountsContext value={{ pendingInvites: invites?.length ?? 0 }}>
      <RootLayout>
        <Outlet />
      </RootLayout>
    </NavCountsContext>
  );
}
