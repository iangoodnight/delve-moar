import { HttpStatus } from '@goodnight-dev/http';
import { delay, http } from 'msw';
import { expect, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { apiError, apiUrl, noContent } from '@/testing/msw/api';

import { VerifyEmailPanel } from './verify-email-panel';

const meta = preview.meta({
  component: VerifyEmailPanel,
  parameters: {
    router: { initialEntries: ['/verify-email?token=demo-token'] },
  },
  title: 'Features/Auth/VerifyEmailPanel',
});

// Auto-submits on mount; the request never settles, so it stays "verifying".
export const Verifying = meta.story({
  parameters: {
    msw: {
      handlers: [
        http.post(apiUrl('/v1/auth/verify-email'), async () => {
          await delay('infinite');
        }),
      ],
    },
  },
});

export const Verified = meta.story({
  parameters: {
    // the green callout's contrast (#668)
    a11y: { test: 'todo' },
    msw: {
      handlers: [http.post(apiUrl('/v1/auth/verify-email'), noContent)],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Your email is verified.'),
    ).toBeInTheDocument();
  },
});

export const Invalid = meta.story({
  parameters: {
    msw: {
      handlers: [
        http.post(apiUrl('/v1/auth/verify-email'), () =>
          apiError({
            developerMessage: 'Token is invalid.',
            errorCode: 'INVALID_TOKEN',
            moreInfo: '',
            status: HttpStatus.BAD_REQUEST,
            userMessage: 'This link is invalid or has expired.',
          }),
        ),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        /this verification link is invalid or has expired/iu,
      ),
    ).toBeInTheDocument();
  },
});

// No token in the URL: renders the invalid-link state without a request.
export const NoToken = meta.story({
  parameters: { router: { initialEntries: ['/verify-email'] } },
});
