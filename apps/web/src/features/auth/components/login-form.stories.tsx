import { HttpStatus } from '@goodnight-dev/http';
import { delay, http } from 'msw';
import { expect, userEvent, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { apiError, apiUrl } from '@/testing/msw/api';

import { LoginForm } from './login-form';

const meta = preview.meta({
  component: LoginForm,
  title: 'Features/Auth/LoginForm',
});

export const Default = meta.story();

export const Submitting = meta.story({
  parameters: {
    msw: {
      handlers: [
        http.post(apiUrl('/v1/auth/login'), async () => {
          await delay('infinite');
        }),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Username or email'), 'mara');
    await userEvent.type(canvas.getByLabelText('Password'), 'correct horse');
    await userEvent.click(canvas.getByRole('button', { name: 'Log in' }));
  },
});

export const WithFormError = meta.story({
  parameters: {
    msw: {
      handlers: [
        http.post(apiUrl('/v1/auth/login'), () =>
          apiError({
            developerMessage: 'Identifier or password is incorrect.',
            errorCode: 'INVALID_CREDENTIALS',
            moreInfo: '',
            status: HttpStatus.UNAUTHORIZED,
            userMessage: 'Invalid username/email or password.',
          }),
        ),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText('Username or email'), 'mara');
    await userEvent.type(canvas.getByLabelText('Password'), 'wrong password');
    await userEvent.click(canvas.getByRole('button', { name: 'Log in' }));
    await expect(
      await canvas.findByText('Invalid username/email or password.'),
    ).toBeInTheDocument();
  },
});
