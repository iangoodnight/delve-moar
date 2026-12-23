import type { ReactElement } from 'react';

import { Head } from '@/components/seo/head';
import { EmailChangeConfirmPanel } from '@/features/auth';

export default function ConfirmEmailChange(): ReactElement {
  return (
    <>
      <Head
        description="Confirm your new DelveMoar email address."
        title="Confirm email change"
      />
      <EmailChangeConfirmPanel />
    </>
  );
}
