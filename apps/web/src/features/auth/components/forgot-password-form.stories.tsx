import { expect, userEvent, within } from 'storybook/test';

import preview from '#.storybook/preview';

import {
  authMock,
  pendingForever,
  resetAuthStory,
  withAuthProviders,
} from './auth-story-helpers';
import { ForgotPasswordForm } from './forgot-password-form';

const meta = preview.meta({
  beforeEach: resetAuthStory,
  component: ForgotPasswordForm,
  decorators: [withAuthProviders],
  title: 'Features/Auth/ForgotPasswordForm',
});

export const Default = meta.story();

export const Submitted = meta.story({
  beforeEach: () => {
    authMock.onPost('/v1/auth/password-reset').reply(202, {
      message: 'If that account exists, a reset link is on its way.',
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByLabelText('Username or email'),
      'mara@example.com',
    );
    await userEvent.click(
      canvas.getByRole('button', { name: 'Send reset link' }),
    );
    await expect(
      await canvas.findByText(/reset link is on its way/i),
    ).toBeInTheDocument();
  },
});

export const Submitting = meta.story({
  beforeEach: () => {
    authMock.onPost('/v1/auth/password-reset').reply(pendingForever);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByLabelText('Username or email'),
      'mara@example.com',
    );
    await userEvent.click(
      canvas.getByRole('button', { name: 'Send reset link' }),
    );
  },
});
