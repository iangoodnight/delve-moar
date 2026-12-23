import { BookOpenIcon, PlusIcon } from '@phosphor-icons/react';
import type { ReactElement } from 'react';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

import { BookFormDialog } from './book-form-dialog';

export function BooksEmptyState(): ReactElement {
  return (
    <EmptyState
      action={
        <BookFormDialog>
          <Button size="3">
            <PlusIcon aria-hidden="true" weight="bold" />
            Create your first book
          </Button>
        </BookFormDialog>
      }
      description="Books are your own collections of monsters, spells, and items. Create your first one to start curating."
      icon={BookOpenIcon}
      title="No books yet"
    />
  );
}
