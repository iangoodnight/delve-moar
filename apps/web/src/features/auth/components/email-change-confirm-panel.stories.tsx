import { expect, within } from 'storybook/test';

import preview from '#.storybook/preview';

import {
  authMock,
  resetAuthStory,
  withAuthProviders,
} from './auth-story-helpers';
import { EmailChangeConfirmPanel } from './email-change-confirm-panel';

const meta = preview.meta({
  beforeEach: resetAuthStory,
  component: EmailChangeConfirmPanel,
  decorators: [withAuthProviders],
  parameters: {
    router: { initialEntries: ['/confirm-email-change?token=demo-token'] },
  },
  title: 'Features/Auth/EmailChangeConfirmPanel',
});

export const Confirmed = meta.story({
  beforeEach: () => {
    authMock.onPost('/v1/auth/email-change/confirm').reply(204);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Your email address has been updated.'),
    ).toBeInTheDocument();
  },
});

export const InvalidToken = meta.story({
  beforeEach: () => {
    authMock.onPost('/v1/auth/email-change/confirm').reply(400, {
      developerMessage: 'Email token is invalid, expired, or already used.',
      errorCode: 'INVALID_TOKEN',
      moreInfo: '',
      status: 400,
      userMessage: 'This link is invalid or has expired.',
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(/this link is invalid or has expired/i),
    ).toBeInTheDocument();
  },
});

export const NoToken = meta.story({
  parameters: { router: { initialEntries: ['/confirm-email-change'] } },
});
