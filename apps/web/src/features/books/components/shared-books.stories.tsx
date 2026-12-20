import type { Meta, StoryObj } from '@storybook/react-vite';

import type { BookSummary } from '../api/get-books';

import {
  booksApiMock,
  DEMO_SHARED_BOOK,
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

function booksList(books: BookSummary[]) {
  return {
    data: books,
    metadata: {
      links: { next: null, prev: null },
      resultset: { count: books.length, limit: 100, offset: 0 },
    },
  };
}

const meta: Meta<typeof SharedBooks> = {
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
};

export default meta;

type Story = StoryObj<typeof SharedBooks>;

export const Default: Story = {
  beforeEach: () => {
    booksApiMock
      .onGet('/v1/books')
      .reply(200, booksList([DEMO_SHARED_BOOK, RUMORS]));
  },
};

export const LoadError: Story = {
  beforeEach: () => {
    booksApiMock.onGet('/v1/books').reply(500, {
      developerMessage: 'boom',
      errorCode: 'INTERNAL',
      moreInfo: '',
      status: 500,
      userMessage: 'Something went wrong. Try again in a moment.',
    });
  },
};
