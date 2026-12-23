import { useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';

import { Callout } from '@/components/ui/callout';
import { Column, Row } from '@/components/ui/layout';
import { Skeleton } from '@/components/ui/loading';
import { RouterLink } from '@/components/ui/navigation';
import { H2, Text } from '@/components/ui/typography';
import { paths } from '@/config/paths';

import type { CampaignBook } from '../api/get-campaign-books';
import { getCampaignBooksQueryOptions } from '../api/get-campaign-books';

import styles from './campaign-books.module.css';
import listStyles from './campaign-list.module.css';
import { ManageCampaignBooks } from './manage-campaign-books';

const HEADING_ID = 'campaign-books-heading';

interface BookListProps {
  readonly books: readonly CampaignBook[];
}

interface BooksHeaderProps {
  readonly books: readonly CampaignBook[];
  readonly campaignId: string;
  readonly isReady: boolean;
  readonly manage: ManageOptions | undefined;
}

interface CampaignBooksProps {
  readonly campaignId: string;
  // the owner's books to offer; omitted for a player, who can't manage them
  readonly manage?: ManageOptions;
}

interface ManageOptions {
  // undefined while the owner's books are still loading
  readonly ownedBooks: readonly CampaignBook[] | undefined;
}

interface NoBooksProps {
  readonly manage: ManageOptions | undefined;
}

export function CampaignBooks({
  campaignId,
  manage,
}: Readonly<CampaignBooksProps>): ReactElement {
  const { data, error, isError, isLoading } = useQuery(
    getCampaignBooksQueryOptions(campaignId),
  );
  const books = data?.data ?? [];
  const isReady = !isLoading && !isError;

  return (
    <Column aria-labelledby={HEADING_ID} asChild gap="3">
      <section>
        <BooksHeader
          books={books}
          campaignId={campaignId}
          isReady={isReady}
          manage={manage}
        />

        {isLoading && (
          <Column aria-busy="true" gap="2">
            <Skeleton height="2rem" width="50%" />
            <Skeleton height="2rem" width="40%" />
          </Column>
        )}

        {isError && (
          <Callout.Root color="red" role="alert">
            <Callout.Text>
              Could not load this campaign&apos;s books. {error.message}
            </Callout.Text>
          </Callout.Root>
        )}

        {isReady && books.length === 0 && <NoBooks manage={manage} />}

        <BookList books={books} />
      </section>
    </Column>
  );
}

// the shared books, each linking to its page, which a player can only read
function BookList({ books }: Readonly<BookListProps>) {
  return books.length === 0 ? null : (
    <ul className={listStyles['list']}>
      {books.map((book) => (
        <li key={book.id} className={listStyles['row']}>
          <RouterLink
            to={paths.accountBookDetail.getHref(book.id)}
            weight="medium"
          >
            {book.name}
          </RouterLink>
          {book.description !== null && book.description !== '' && (
            <Text
              as="p"
              className={styles['description']}
              color="gray"
              size="2"
            >
              {book.description}
            </Text>
          )}
        </li>
      ))}
    </ul>
  );
}

// the heading, the owner's way to manage the books, and who can read them
function BooksHeader({
  books,
  campaignId,
  isReady,
  manage,
}: Readonly<BooksHeaderProps>) {
  return (
    <>
      <Row align="center" gap="3" justify="between" wrap="wrap">
        <H2 id={HEADING_ID}>Books</H2>
        {manage !== undefined && isReady && (
          <ManageCampaignBooks
            campaignId={campaignId}
            enabledBooks={books}
            ownedBooks={manage.ownedBooks}
          />
        )}
      </Row>
      <Text color="gray" size="2">
        {manage === undefined
          ? 'Your DM shares these books with everyone in this campaign.'
          : 'Players in this campaign can read everything in these books.'}
      </Text>
    </>
  );
}

function NoBooks({ manage }: Readonly<NoBooksProps>) {
  if (manage === undefined) {
    return <Text size="2">Your DM hasn&apos;t shared any books yet.</Text>;
  }
  if (manage.ownedBooks?.length === 0) {
    return (
      <Text size="2">
        You don&apos;t have any books yet.{' '}
        <RouterLink to={paths.accountBooks.getHref()} underline="always">
          Create one in My books
        </RouterLink>{' '}
        to share it here.
      </Text>
    );
  }
  return (
    <Text size="2">
      No books are turned on yet. Use Manage books to share one with your
      players.
    </Text>
  );
}
