import { expect, userEvent, within } from 'storybook/test';

import preview from '#.storybook/preview';

import {
  authMock,
  pendingForever,
  resetAuthStory,
  withAuthProviders,
} from './auth-story-helpers';
import { SignupForm } from './signup-form';

async function fillSignup(
  canvasElement: HTMLElement,
  confirmPassword = 'correct horse',
) {
  const canvas = within(canvasElement);
  await userEvent.type(canvas.getByLabelText('Username'), 'mara');
  await userEvent.type(canvas.getByLabelText('Email'), 'mara@example.com');
  await userEvent.type(canvas.getByLabelText('Password'), 'correct horse');
  await userEvent.type(
    canvas.getByLabelText('Confirm password'),
    confirmPassword,
  );
  return canvas;
}

const meta = preview.meta({
  beforeEach: resetAuthStory,
  component: SignupForm,
  decorators: [withAuthProviders],
  title: 'Features/Auth/SignupForm',
});

export const Default = meta.story();

export const PasswordMismatch = meta.story({
  play: async ({ canvasElement }) => {
    const canvas = await fillSignup(canvasElement, 'different');
    await userEvent.click(
      canvas.getByRole('button', { name: 'Create account' }),
    );
    await expect(
      await canvas.findByText('Passwords do not match.'),
    ).toBeInTheDocument();
  },
});

export const UsernameTaken = meta.story({
  beforeEach: () => {
    authMock.onPost('/v1/auth/signup').reply(409, {
      developerMessage: "Username 'mara' is already taken.",
      errorCode: 'USERNAME_TAKEN',
      moreInfo: '',
      status: 409,
      userMessage: 'That username is taken.',
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = await fillSignup(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Create account' }),
    );
    await expect(
      await canvas.findByText('That username is taken.'),
    ).toBeInTheDocument();
  },
});

export const Submitting = meta.story({
  beforeEach: () => {
    authMock.onPost('/v1/auth/signup').reply(pendingForever);
  },
  play: async ({ canvasElement }) => {
    const canvas = await fillSignup(canvasElement);
    await userEvent.click(
      canvas.getByRole('button', { name: 'Create account' }),
    );
  },
});
