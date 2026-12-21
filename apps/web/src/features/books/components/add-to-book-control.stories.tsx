import { expect, waitFor, within } from 'storybook/test';

import preview from '#.storybook/preview';
import { DEMO_USER } from '@/testing/fixtures/auth';
import { DEMO_BOOK } from '@/testing/fixtures/books';
import { bookList } from '@/testing/msw/books';

import type { BookSummary } from '../api/get-books';

import { AddToBookControl } from './add-to-book-control';

const CONTENT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const SECOND_BOOK: BookSummary = {
  ...DEMO_BOOK,
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Homebrew drafts',
};

const meta = preview.meta({
  args: { contentId: CONTENT_ID, contentType: 'monster', memberships: [] },
  component: AddToBookControl,
  parameters: {
    docs: {
      description: {
        component:
          'On a content detail page, saves the item to the reader’s ' +
          'books. Anonymous visitors get a muted control that opens a ' +
          'sign-in popover; signed-in visitors get a checklist of their ' +
          'books. Open the control to see the menu.',
      },
    },
  },
  title: 'Features/Books/AddToBookControl',
});

// Signed out: a muted control that opens a sign-in popover.
export const Anonymous = meta.story({
  // the faded label's contrast (#670)
  parameters: { a11y: { test: 'todo' } },
});

// Signed in, the trigger opens the reader's book menu instead of the prompt.
export const NoBooksYet = meta.story({
  parameters: {
    auth: { user: DEMO_USER },
    msw: { handlers: [bookList([])] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(async () => {
      await expect(
        canvas.getByRole('button', { name: 'Add to book' }),
      ).toHaveAttribute('aria-haspopup', 'menu');
    });
  },
});

export const WithBooks = meta.story({
  args: {
    memberships: [
      { id: DEMO_BOOK.id, name: DEMO_BOOK.name, slug: DEMO_BOOK.slug },
    ],
  },
  parameters: {
    auth: { user: DEMO_USER },
    msw: { handlers: [bookList([DEMO_BOOK, SECOND_BOOK])] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole('button', { name: 'In 1 book' }),
    ).toBeInTheDocument();
  },
});
