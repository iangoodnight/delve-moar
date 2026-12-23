import type { ReactElement } from 'react';

import { Head } from '@/components/seo/head';
import { AccountPanel } from '@/features/auth';

export default function Profile(): ReactElement {
  return (
    <>
      <Head description="Manage your DelveMoar account." title="My profile" />
      <AccountPanel />
    </>
  );
}
