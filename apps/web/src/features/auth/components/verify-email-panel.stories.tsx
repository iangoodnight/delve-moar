import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';

import {
  authMock,
  pendingForever,
  resetAuthStory,
  withAuthProviders,
} from './auth-story-helpers';
import { VerifyEmailPanel } from './verify-email-panel';

const meta: Meta<typeof VerifyEmailPanel> = {
  beforeEach: resetAuthStory,
  component: VerifyEmailPanel,
  decorators: [withAuthProviders],
  parameters: {
    router: { initialEntries: ['/verify-email?token=demo-token'] },
  },
  title: 'Features/Auth/VerifyEmailPanel',
};

export default meta;

type Story = StoryObj<typeof VerifyEmailPanel>;

// Auto-submits on mount; the request never settles, so it stays "verifying".
export const Verifying: Story = {
  beforeEach: () => {
    authMock.onPost('/v1/auth/verify-email').reply(pendingForever);
  },
};

export const Verified: Story = {
  beforeEach: () => {
    authMock.onPost('/v1/auth/verify-email').reply(204);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Your email is verified.'),
    ).toBeInTheDocument();
  },
};

export const Invalid: Story = {
  beforeEach: () => {
    authMock.onPost('/v1/auth/verify-email').reply(400, {
      developerMessage: 'Token is invalid.',
      errorCode: 'INVALID_TOKEN',
      moreInfo: '',
      status: 400,
      userMessage: 'This link is invalid or has expired.',
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        /this verification link is invalid or has expired/i,
      ),
    ).toBeInTheDocument();
  },
};

// No token in the URL: renders the invalid-link state without a request.
export const NoToken: Story = {
  parameters: { router: { initialEntries: ['/verify-email'] } },
};
