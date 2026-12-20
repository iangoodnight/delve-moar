import { http } from 'msw';
import { expect, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { DEMO_USER } from '@/testing/fixtures/auth';
import { apiUrl, noContent } from '@/testing/msw/api';

import { AccountPanel } from './account-panel';

const meta = preview.meta({
  component: AccountPanel,
  title: 'Features/Auth/AccountPanel',
});

export const Verified = meta.story({
  parameters: { auth: { user: { ...DEMO_USER, emailVerified: true } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('mara')).toBeInTheDocument();
  },
});

export const Unverified = meta.story({
  parameters: {
    auth: { user: { ...DEMO_USER, emailVerified: false } },
    msw: {
      handlers: [http.post(apiUrl('/v1/auth/resend-verification'), noContent)],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Unverified')).toBeInTheDocument();
  },
});
