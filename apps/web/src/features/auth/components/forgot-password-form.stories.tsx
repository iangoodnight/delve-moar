import { HttpStatus } from '@goodnight-dev/http';
import { delay, http, HttpResponse } from 'msw';
import { expect, userEvent, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { apiUrl } from '@/testing/msw/api';

import { ForgotPasswordForm } from './forgot-password-form';

const meta = preview.meta({
  component: ForgotPasswordForm,
  title: 'Features/Auth/ForgotPasswordForm',
});

export const Default = meta.story();

export const Submitted = meta.story({
  parameters: {
    // the green callout's contrast (#668)
    a11y: { test: 'todo' },
    msw: {
      handlers: [
        http.post(apiUrl('/v1/auth/password-reset'), () =>
          HttpResponse.json(
            { message: 'If that account exists, a reset link is on its way.' },
            { status: HttpStatus.ACCEPTED },
          ),
        ),
      ],
    },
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
      await canvas.findByText(/reset link is on its way/iu),
    ).toBeInTheDocument();
  },
});

export const Submitting = meta.story({
  parameters: {
    msw: {
      handlers: [
        http.post(apiUrl('/v1/auth/password-reset'), async () => {
          await delay('infinite');
        }),
      ],
    },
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
