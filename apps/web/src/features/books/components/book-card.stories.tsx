import preview from '#.storybook/preview';
import { AddCard } from '@/components/ui/add-card';
import { Column } from '@/components/ui/layout';
import { DEMO_BOOK, DEMO_SHARED_BOOK } from '@/testing/fixtures/books';

import type { BookSummary } from '../api/get-books';

import { BookCard } from './book-card';
import { BookCardSkeleton } from './book-card-skeleton';
import { BookFormDialog } from './book-form-dialog';
import { withQueryClient } from './book-story-helpers';

const meta = preview.meta({
  component: BookCard,
  decorators: [
    withQueryClient,
    (Story) => (
      <Column gap="4" style={{ maxWidth: 360 }}>
        <Story />
      </Column>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'A single book in the My Books grid. The title links to the ' +
          'book detail. On your own book the corner buttons open the rename ' +
          'and delete dialogs (which is why the card needs a QueryClient in ' +
          'isolation); a book shared with you through a campaign says who ' +
          'shared it and has no buttons.',
      },
    },
  },
  title: 'Features/Books/BookCard',
});

const NO_DESCRIPTION: BookSummary = {
  ...DEMO_BOOK,
  description: null,
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Untitled draft',
};

const LONG: BookSummary = {
  ...DEMO_BOOK,
  description:
    'A long description that runs past two lines so we can see the clamp ' +
    'hold the card height steady. Encounters, magic items, NPC stat blocks, ' +
    'and a few cursed surprises for the back half of the campaign.',
  id: '33333333-3333-3333-3333-333333333333',
  name: 'Homebrew monsters, traps, and treasure for the whole campaign arc',
};

export const Default = meta.story({
  args: { book: DEMO_BOOK },
});

// read-only: shared with you through a campaign, so no rename or delete
export const Shared = meta.story({
  args: { book: DEMO_SHARED_BOOK },
});

export const NoDescription = meta.story({
  args: { book: NO_DESCRIPTION },
});

export const LongContent = meta.story({
  args: { book: LONG },
});

// Owned cards followed by the add-a-book affordance, as they stack in the grid.
export const WithAddCard = meta.story({
  render: () => (
    <>
      <BookCard book={DEMO_BOOK} />
      <BookFormDialog>
        <AddCard label="New book" />
      </BookFormDialog>
    </>
  ),
});

// The loading placeholder rendered while My Books fetches.
export const Loading = meta.story({
  render: () => <BookCardSkeleton />,
});
