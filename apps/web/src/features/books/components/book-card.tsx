import { useHoverPrefetch } from '@goodnight-dev/react-hooks';
import { PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactElement, Ref } from 'react';

import { IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Column, Row } from '@/components/ui/layout';
import { RouterLink } from '@/components/ui/navigation';
import { Text } from '@/components/ui/typography';
import { paths } from '@/config/paths';

import { prefetchBook } from '../api/get-book';
import type { BookSummary } from '../api/get-books';

import styles from './book-card.module.css';
import { BookFormDialog } from './book-form-dialog';
import { DeleteBookDialog } from './delete-book-dialog';
import { SharedBy } from './shared-by';

const UPDATED_FORMAT = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
});

interface BookCardProps {
  readonly book: BookSummary;
  // let My books move focus on once this card is deleted
  readonly deleteRef?: Ref<HTMLButtonElement>;
  readonly onDeleteConfirm?: () => void;
}

export function BookCard({
  book,
  deleteRef,
  onDeleteConfirm,
}: Readonly<BookCardProps>): ReactElement {
  const deletionLabel = `Delete ${book.name}`;
  const editLabel = `Edit ${book.name}`;
  const queryClient = useQueryClient();
  const hover = useHoverPrefetch(() => {
    prefetchBook(queryClient, book.id);
  });

  return (
    <Card className={styles['card']} size="3">
      <Column gap="2" height="100%">
        <Row align="start" gap="2" justify="between">
          <RouterLink
            className={styles['name-link']}
            size="4"
            to={paths.accountBookDetail.getHref(book.id)}
            weight="medium"
            {...hover}
          >
            {book.name}
          </RouterLink>
          {book.role === 'owner' && (
            <Row flexShrink="0" gap="3">
              <BookFormDialog book={book} tooltip={editLabel}>
                <IconButton
                  aria-label={editLabel}
                  radius="large"
                  variant="ghost"
                >
                  <PencilSimpleIcon aria-hidden="true" />
                </IconButton>
              </BookFormDialog>
              <DeleteBookDialog
                bookId={book.id}
                bookName={book.name}
                tooltip={deletionLabel}
                {...(onDeleteConfirm !== undefined && {
                  onConfirm: onDeleteConfirm,
                })}
              >
                <IconButton
                  aria-label={deletionLabel}
                  color="red"
                  radius="large"
                  ref={deleteRef}
                  variant="ghost"
                >
                  <TrashIcon aria-hidden="true" />
                </IconButton>
              </DeleteBookDialog>
            </Row>
          )}
        </Row>

        <SharedBy book={book} />

        {book.description !== null && book.description !== '' && (
          <Text className={styles['description']} color="gray" size="2">
            {book.description}
          </Text>
        )}

        <Row mt="auto" pt="2">
          <Text color="gray" size="1">
            Updated {UPDATED_FORMAT.format(new Date(book.updatedAt))}
          </Text>
        </Row>
      </Column>
    </Card>
  );
}
