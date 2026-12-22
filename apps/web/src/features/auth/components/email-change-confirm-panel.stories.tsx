import { HttpStatus } from '@goodnight-dev/http';
import { http } from 'msw';
import { expect, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { apiError, apiUrl, noContent } from '@/testing/msw/api';

import { EmailChangeConfirmPanel } from './email-change-confirm-panel';

const meta = preview.meta({
  component: EmailChangeConfirmPanel,
  parameters: {
    router: { initialEntries: ['/confirm-email-change?token=demo-token'] },
  },
  title: 'Features/Auth/EmailChangeConfirmPanel',
});

export const Confirmed = meta.story({
  parameters: {
    // the green callout's contrast (#668)
    a11y: { test: 'todo' },
    msw: {
      handlers: [http.post(apiUrl('/v1/auth/email-change/confirm'), noContent)],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText('Your email address has been updated.'),
    ).toBeInTheDocument();
  },
});

export const InvalidToken = meta.story({
  parameters: {
    msw: {
      handlers: [
        http.post(apiUrl('/v1/auth/email-change/confirm'), () =>
          apiError({
            developerMessage:
              'Email token is invalid, expired, or already used.',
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
      await canvas.findByText(/this link is invalid or has expired/iu),
    ).toBeInTheDocument();
  },
});

export const NoToken = meta.story({
  parameters: { router: { initialEntries: ['/confirm-email-change'] } },
});
