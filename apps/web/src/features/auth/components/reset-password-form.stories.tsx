import { delay, http } from 'msw';
import { expect, userEvent, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { apiUrl, noContent } from '@/testing/msw/api';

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
  component: ResetPasswordForm,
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
  parameters: {
    // the green callout's contrast (#668)
    a11y: { test: 'todo' },
    msw: {
      handlers: [
        http.post(apiUrl('/v1/auth/password-reset/confirm'), noContent),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = await fillReset(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Reset password' }),
    );
    await expect(
      await canvas.findByText(/your password has been reset/iu),
    ).toBeInTheDocument();
  },
});

export const Submitting = meta.story({
  parameters: {
    msw: {
      handlers: [
        http.post(apiUrl('/v1/auth/password-reset/confirm'), async () => {
          await delay('infinite');
        }),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = await fillReset(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Reset password' }),
    );
  },
});
