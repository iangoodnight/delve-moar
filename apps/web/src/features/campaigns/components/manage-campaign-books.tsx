import { BooksIcon, CaretDownIcon } from '@phosphor-icons/react';
import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { paths } from '@/config/paths';

import {
  useDisableCampaignBook,
  useEnableCampaignBook,
} from '../api/campaign-books';
import type { CampaignBook } from '../api/get-campaign-books';

import styles from './campaign-books.module.css';

interface ManageCampaignBooksProps {
  readonly campaignId: string;
  readonly enabledBooks: readonly CampaignBook[];
  // undefined while the owner's books are still loading
  readonly ownedBooks: readonly CampaignBook[] | undefined;
}

export function ManageCampaignBooks({
  campaignId,
  enabledBooks,
  ownedBooks,
}: Readonly<ManageCampaignBooksProps>): ReactElement {
  const enableBook = useEnableCampaignBook();
  const disableBook = useDisableCampaignBook();
  const enabledIds = new Set(enabledBooks.map(({ id }) => id));

  const toggle = (book: CampaignBook, isEnabled: boolean) => {
    const mutation = isEnabled ? enableBook : disableBook;
    mutation.mutate({ book, campaignId });
  };

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <Button variant="soft">
          <BooksIcon aria-hidden="true" />
          Manage books
          <CaretDownIcon aria-hidden="true" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" className={styles['menu']}>
        {ownedBooks === undefined && (
          <DropdownMenu.Item disabled>Loading...</DropdownMenu.Item>
        )}
        {ownedBooks?.length === 0 && (
          <DropdownMenu.Item asChild>
            <Link to={paths.accountBooks.getHref()}>Create a book</Link>
          </DropdownMenu.Item>
        )}
        {ownedBooks?.map((book) => (
          <DropdownMenu.CheckboxItem
            key={book.id}
            checked={enabledIds.has(book.id)}
            onCheckedChange={(checked) => {
              toggle(book, checked);
            }}
            // keep the menu open so several books can be toggled in a row
            onSelect={(event) => {
              event.preventDefault();
            }}
          >
            <span className={styles['menu-label']}>{book.name}</span>
          </DropdownMenu.CheckboxItem>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
