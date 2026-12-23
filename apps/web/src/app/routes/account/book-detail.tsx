import type { ReactElement } from 'react';
import { useParams } from 'react-router-dom';

import { Head } from '@/components/seo/head';
import { Box, Column, Row } from '@/components/ui/layout';
import { LoadError } from '@/components/ui/load-error';
import { Spinner } from '@/components/ui/loading';
import { RouterLink } from '@/components/ui/navigation';
import { H1, Text } from '@/components/ui/typography';
import { paths } from '@/config/paths';
import { BookContents, SharedBy } from '@/features/books';
import { useBook } from '@/features/books/api';

export default function AccountBookDetail(): ReactElement {
  const { bookId = '' } = useParams<{ bookId: string }>();
  const safeId = bookId;

  const { data: book, error, isError, isLoading } = useBook({ bookId: safeId });

  return (
    <Column aria-busy={isLoading} gap="4" mb="8">
      <Head title={book?.name ?? 'Book'} />

      {isLoading && (
        <Row justify="center" py="6">
          <Spinner size="3" />
        </Row>
      )}

      {isError && (
        <LoadError
          error={error}
          failed="Could not load this book."
          notFound="Book not found."
        />
      )}

      {book && (
        <>
          <H1>{book.name}</H1>
          <SharedBy book={book} />
          {book.description !== null && book.description !== '' && (
            <Text color="gray">{book.description}</Text>
          )}
          <BookContents book={book} />
        </>
      )}

      <Box>
        <RouterLink to={paths.accountBooks.getHref()}>
          Back to my books
        </RouterLink>
      </Box>
    </Column>
  );
}
