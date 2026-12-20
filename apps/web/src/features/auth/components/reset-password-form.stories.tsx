import { expect, userEvent, within } from 'storybook/test';

import preview from '#.storybook/preview';

import {
  authMock,
  pendingForever,
  resetAuthStory,
  withAuthProviders,
} from './auth-story-helpers';
import { ResetPasswordForm } from './reset-password-form';

async function fillReset(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.type(canvas.getByLabelText('New password'), 'brand new pw');
  await userEvent.type(
    canvas.getByLabelText('Confirm new password'),
    'brand new pw',
  );
  return canvas;
}

const meta = preview.meta({
  beforeEach: resetAuthStory,
  component: ResetPasswordForm,
  decorators: [withAuthProviders],
  parameters: {
    router: { initialEntries: ['/reset-password?token=demo-token'] },
  },
  title: 'Features/Auth/ResetPasswordForm',
});

export const Default = meta.story();

// No token in the URL: the form renders its invalid-link state instead.
export const InvalidLink = meta.story({
  parameters: { router: { initialEntries: ['/reset-password'] } },
});

export const Submitted = meta.story({
  beforeEach: () => {
    authMock.onPost('/v1/auth/password-reset/confirm').reply(204);
  },
  play: async ({ canvasElement }) => {
    const canvas = await fillReset(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Reset password' }),
    );
    await expect(
      await canvas.findByText(/your password has been reset/i),
    ).toBeInTheDocument();
  },
});

export const Submitting = meta.story({
  beforeEach: () => {
    authMock.onPost('/v1/auth/password-reset/confirm').reply(pendingForever);
  },
  play: async ({ canvasElement }) => {
    const canvas = await fillReset(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Reset password' }),
    );
  },
});
