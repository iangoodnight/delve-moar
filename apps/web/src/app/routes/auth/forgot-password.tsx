import type { ReactElement } from 'react';

import { Head } from '@/components/seo/head';
import { ForgotPasswordForm } from '@/features/auth';

export default function ForgotPassword(): ReactElement {
  return (
    <>
      <Head
        description="Request a password reset link."
        title="Forgot password"
      />
      <ForgotPasswordForm />
    </>
  );
}
