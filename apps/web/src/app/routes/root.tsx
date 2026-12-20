import { useEffect } from 'react';
import { Outlet, useRouteError } from 'react-router-dom';

import { NavCountsContext } from '@/components/layouts/nav-counts';
import { RootLayout } from '@/components/layouts/root-layout';
import { useMyInvites } from '@/features/campaigns/api';
import { useAuth } from '@/lib/auth';
import { claimReload, isPreloadError, reloadPage } from '@/lib/preload-errors';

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

export function ErrorBoundary() {
  const stale = isPreloadError(useRouteError());

  // a chunk a newer deploy replaced: reload this page onto the new deploy
  useEffect(() => {
    if (stale && claimReload()) reloadPage();
  }, [stale]);

  return (
    <RootLayout>
      <h1>Something went wrong.</h1>
    </RootLayout>
  );
}
