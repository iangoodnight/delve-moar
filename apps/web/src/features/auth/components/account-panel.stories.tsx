import { expect, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { DEMO_USER } from '@/testing/fixtures/auth';

import { AccountPanel } from './account-panel';
import {
  authMock,
  resetAuthStory,
  withAuthProviders,
} from './auth-story-helpers';

const meta = preview.meta({
  beforeEach: [
    resetAuthStory,
    () => {
      // The readable cookie lets the auth context hydrate from /me.
      document.cookie = 'dm_csrf=demo';
      return () => {
        document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
      };
    },
  ],
  component: AccountPanel,
  decorators: [withAuthProviders],
  title: 'Features/Auth/AccountPanel',
});

export const Verified = meta.story({
  beforeEach: () => {
    authMock
      .onGet('/v1/auth/me')
      .reply(200, { ...DEMO_USER, emailVerified: true });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('mara')).toBeInTheDocument();
  },
});

export const Unverified = meta.story({
  beforeEach: () => {
    authMock
      .onGet('/v1/auth/me')
      .reply(200, { ...DEMO_USER, emailVerified: false });
    authMock.onPost('/v1/auth/resend-verification').reply(204);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Unverified')).toBeInTheDocument();
  },
});
