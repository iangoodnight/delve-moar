import { HttpStatus } from '@goodnight-dev/http';
import { http } from 'msw';
import { expect, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { DEMO_SHARED_BOOK } from '@/testing/fixtures/books';
import { apiError, apiUrl } from '@/testing/msw/api';
import { bookList } from '@/testing/msw/books';

import type { BookSummary } from '../api/get-books';

import { SharedBooks } from './shared-books';

// a second campaign, a second DM
const RUMORS: BookSummary = {
  ...DEMO_SHARED_BOOK,
  description: null,
  id: '88888888-8888-8888-8888-888888888888',
  name: 'Port Nyanzaru rumors',
  owner: { username: 'rhea' },
};

const meta = preview.meta({
  component: SharedBooks,
  parameters: {
    docs: {
      description: {
        component:
          'The "Shared with you" section at the foot of My Books: books a ' +
          'DM shares with a campaign you play in, as read-only cards that ' +
          'say who shared them. It renders nothing until at least one book ' +
          'is shared with you.',
      },
    },
  },
  title: 'Features/Books/SharedBooks',
});

export const Default = meta.story({
  parameters: { msw: { handlers: [bookList([DEMO_SHARED_BOOK, RUMORS])] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(RUMORS.name)).toBeInTheDocument();
  },
});

export const LoadError = meta.story({
  parameters: {
    msw: {
      handlers: [
        http.get(apiUrl('/v1/books'), () =>
          apiError({
            developerMessage: 'boom',
            errorCode: 'INTERNAL',
            moreInfo: '',
            status: HttpStatus.INTERNAL_SERVER_ERROR,
            userMessage: 'Something went wrong. Try again in a moment.',
          }),
        ),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('alert')).toBeInTheDocument();
  },
});
