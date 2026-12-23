import { useRemovalFocus } from '@goodnight-dev/react-hooks';
import { PlusIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useRef } from 'react';

import { AddCard } from '@/components/ui/add-card';
import { Button } from '@/components/ui/button';
import { Callout } from '@/components/ui/callout';
import { Column, Grid, Row } from '@/components/ui/layout';
import { H1, Text } from '@/components/ui/typography';

import { getOwnedBooksQueryOptions } from '../api/get-books';
import { BOOK_GRID_COLUMNS } from '../constants';

import { BookCard } from './book-card';
import { BookCardSkeleton } from './book-card-skeleton';
import { BookFormDialog } from './book-form-dialog';
import { BooksEmptyState } from './books-empty-state';
import { SharedBooks } from './shared-books';

const SKELETON_COUNT = 3;

export function MyBooks(): ReactElement {
  const { data, error, isError, isLoading } = useQuery(
    getOwnedBooksQueryOptions(),
  );
  const books = data?.data ?? [];
  // takes focus once the last book is deleted
  const heading = useRef<HTMLHeadingElement>(null);
  const focus = useRemovalFocus(
    books.map(({ id }) => id),
    heading,
  );

  return (
    <Column gap="4">
      <Row align="center" gap="3" justify="between" wrap="wrap">
        <H1 ref={heading} tabIndex={-1}>
          My books
        </H1>
        <BookFormDialog>
          <Button size="3">
            <PlusIcon aria-hidden="true" weight="bold" />
            New book
          </Button>
        </BookFormDialog>
      </Row>
      <Text color="gray" size="2">
        Collections you own. Add monsters, spells, and items to a book from
        anywhere in the app.
      </Text>

      {isLoading && (
        <Grid aria-busy="true" columns={BOOK_GRID_COLUMNS} gap="4">
          {Array.from({ length: SKELETON_COUNT }, (_, index) => (
            <BookCardSkeleton key={index} />
          ))}
        </Grid>
      )}

      {isError && (
        <Callout.Root color="red" role="alert">
          <Callout.Text>
            Could not load your books. {error.message}
          </Callout.Text>
        </Callout.Root>
      )}

      {!isLoading && !isError && books.length === 0 && <BooksEmptyState />}

      {books.length > 0 && (
        <Grid columns={BOOK_GRID_COLUMNS} gap="4">
          {books.map((book) => (
            <BookCard
              key={book.id}
              book={book}
              deleteRef={focus.target(book.id)}
              onDeleteConfirm={() => {
                focus.removing(book.id);
              }}
            />
          ))}
          <BookFormDialog>
            <AddCard label="New book" />
          </BookFormDialog>
        </Grid>
      )}

      <SharedBooks />
    </Column>
  );
}
