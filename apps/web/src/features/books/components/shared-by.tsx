import type { ReactElement } from 'react';

import { Text } from '@/components/ui/typography';

import type { BookSummary } from '../api/get-books';

interface SharedByProps {
  readonly book: Pick<BookSummary, 'owner' | 'role'>;
}

// a system book has no owner to name
export function SharedBy({
  book,
}: Readonly<SharedByProps>): ReactElement | null {
  if (book.role === 'owner' || book.owner === null) {
    return null;
  }
  return (
    <Text color="gray" size="2">
      Shared by {book.owner.username}
    </Text>
  );
}
