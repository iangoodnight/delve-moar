import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';

import { Callout } from '@/components/ui/callout';
import { Column, Grid } from '@/components/ui/layout';
import { H2, Text } from '@/components/ui/typography';

import { getSharedBooksQueryOptions } from '../api/get-books';
import { BOOK_GRID_COLUMNS } from '../constants';

import { BookCard } from './book-card';

const HEADING_ID = 'shared-books-heading';

// most people have nothing shared with them, so nothing shows until there is
export function SharedBooks(): ReactElement | null {
  const { data, error, isError } = useQuery(getSharedBooksQueryOptions());
  const books = data?.data ?? [];

  if (!isError && books.length === 0) {
    return null;
  }

  return (
    <Column aria-labelledby={HEADING_ID} asChild gap="3" mt="4">
      <section>
        <H2 id={HEADING_ID}>Shared with you</H2>
        <Text color="gray" size="2">
          Books shared with the campaigns you play in. You can read them; only
          the DM who shared one can change it.
        </Text>

        {isError ? (
          <Callout.Root color="red" role="alert">
            <Callout.Text>
              Could not load the books shared with you. {error.message}
            </Callout.Text>
          </Callout.Root>
        ) : (
          <Grid columns={BOOK_GRID_COLUMNS} gap="4">
            {books.map((book) => (
              <BookCard key={book.id} book={book} />
            ))}
          </Grid>
        )}
      </section>
    </Column>
  );
}
