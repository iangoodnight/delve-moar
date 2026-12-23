import { BookIcon } from '@phosphor-icons/react';
import type { ReactElement, ReactNode } from 'react';

import { FormTextArea, FormTextField } from '@/components/ui/form';
import { FormDialog } from '@/components/ui/form-dialog';
import { notify } from '@/lib/notifications';

import { useCreateBook } from '../api/create-book';
import type { Book } from '../api/get-book';
import type { BookSummary } from '../api/get-books';
import { useUpdateBook } from '../api/update-book';
import { bookFormSchema } from '../schemas';

interface BookFormDialogProps {
  // present -> edit that book; absent -> create a new one
  readonly book?: Book | BookSummary;
  readonly children: ReactNode;
  // wraps the trigger so an icon-only button gets a hover/focus label
  readonly tooltip?: string;
}

export function BookFormDialog({
  book,
  children,
  tooltip,
}: Readonly<BookFormDialogProps>): ReactElement {
  const bookCreation = useCreateBook();
  const bookUpdate = useUpdateBook();
  const isEdit = book !== undefined;
  const isPending = bookCreation.isPending || bookUpdate.isPending;

  return (
    <FormDialog
      defaultValues={
        isEdit
          ? { description: book.description ?? '', name: book.name }
          : undefined
      }
      description={
        isEdit
          ? 'Rename this book or update its description.'
          : 'Name your collection. You can add content to it later.'
      }
      onSubmit={(values, _methods, close) => {
        const description =
          values.description === '' ? null : values.description;
        if (isEdit) {
          bookUpdate.mutate(
            { bookId: book.id, data: { description, name: values.name } },
            {
              onSuccess: () => {
                close();
                notify.success(`Book "${values.name}" updated!`);
              },
            },
          );
          return;
        }
        bookCreation.mutate(
          { description, name: values.name },
          {
            onSuccess: () => {
              close();
              notify.success(
                `Book "${values.name}" created! You can add monsters, spells, and items to it now.`,
              );
            },
          },
        );
      }}
      schema={bookFormSchema}
      submitIcon={<BookIcon aria-hidden="true" weight="bold" />}
      submitLabel={isEdit ? 'Save' : 'Create book'}
      submitting={isPending}
      title={isEdit ? 'Edit book' : 'New book'}
      trigger={children}
      triggerTooltip={tooltip}
    >
      {() => (
        <>
          <FormTextField
            helpText="This is the name of your book. You can change it later."
            label="Name"
            name="name"
            placeholder="Monstrous Books of Monsters"
          />
          <FormTextArea
            helpText="This is an optional description for your book. You can change it later."
            label="Description"
            name="description"
            placeholder="Behold and tremble at the monstrous contents of this book!"
            resize="vertical"
          />
        </>
      )}
    </FormDialog>
  );
}
