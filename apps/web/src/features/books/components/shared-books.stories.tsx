import preview from '#.storybook/preview';
import { DEMO_SHARED_BOOK } from '@/testing/fixtures/books';
import { demoPage } from '@/testing/fixtures/page';

import type { BookSummary } from '../api/get-books';

import {
  booksApiMock,
  mockBooksApi,
  withQueryClient,
} from './book-story-helpers';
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
  beforeEach: [mockBooksApi],
  component: SharedBooks,
  decorators: [withQueryClient],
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
  beforeEach: () => {
    booksApiMock
      .onGet('/v1/books')
      .reply(200, demoPage([DEMO_SHARED_BOOK, RUMORS]));
  },
});

export const LoadError = meta.story({
  beforeEach: () => {
    booksApiMock.onGet('/v1/books').reply(500, {
      developerMessage: 'boom',
      errorCode: 'INTERNAL',
      moreInfo: '',
      status: 500,
      userMessage: 'Something went wrong. Try again in a moment.',
    });
  },
});
