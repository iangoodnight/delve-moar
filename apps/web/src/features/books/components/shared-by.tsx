import { Text } from '@/components/ui/typography';

import type { BookSummary } from '../api/get-books';

interface SharedByProps {
  readonly book: Pick<BookSummary, 'isSystem' | 'owner' | 'role'>;
}

// owner is null only on a system book, and nobody shares one of those
export function SharedBy({ book }: Readonly<SharedByProps>) {
  if (book.role === 'owner' || book.isSystem) {
    return null;
  }
  return (
    <Text color="gray" size="2">
      Shared by {book.owner.username}
    </Text>
  );
}
