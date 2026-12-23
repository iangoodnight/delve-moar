import type { ReactElement } from 'react';
import { useRef, useState } from 'react';

import { Box } from '@/components/ui/layout';
import { Tabs } from '@/components/ui/tabs';

import type { Book } from '../api/get-book';
import type { SortDirection } from '../constants';
import { DEFAULT_SORT_COLUMN, DEFAULT_SORT_DIRECTION } from '../constants';
import { useHashTab } from '../hooks';

import {
  BookItemsSection,
  BookMonstersSection,
  BookSpellsSection,
} from './book-content-sections';

const TABS = ['monsters', 'spells', 'items'] as const;
interface ContentFilter {
  readonly search: string;
  readonly sortColumn: string;
  readonly sortDirection: SortDirection;
}

type ContentTab = (typeof TABS)[number];

type FilterState = Readonly<Record<ContentTab, ContentFilter>>;

const INITIAL_FILTER: ContentFilter = {
  search: '',
  sortColumn: DEFAULT_SORT_COLUMN,
  sortDirection: DEFAULT_SORT_DIRECTION,
};

const INITIAL_FILTERS: FilterState = {
  items: INITIAL_FILTER,
  monsters: INITIAL_FILTER,
  spells: INITIAL_FILTER,
};

interface BookContentsProps {
  readonly book: Book;
}

export function BookContents({
  book,
}: Readonly<BookContentsProps>): ReactElement {
  // a book shared with you reads the same, minus the remove buttons
  const canRemove = book.role === 'owner';
  const [tab, setTab] = useHashTab(TABS, 'monsters');
  // Hoisted so search/sort survive the tab unmount/remount on switch.
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const monstersTab = useRef<HTMLButtonElement>(null);
  const spellsTab = useRef<HTMLButtonElement>(null);
  const itemsTab = useRef<HTMLButtonElement>(null);

  const patch = (type: ContentTab, next: Partial<ContentFilter>) => {
    setFilters((previous) => ({
      ...previous,
      [type]: { ...previous[type], ...next },
    }));
  };

  const toggleDirection = (type: ContentTab) => {
    setFilters((previous) => ({
      ...previous,
      [type]: {
        ...previous[type],
        sortDirection: previous[type].sortDirection === 'asc' ? 'desc' : 'asc',
      },
    }));
  };

  return (
    <Tabs.Root onValueChange={setTab} value={tab}>
      <Tabs.List>
        <Tabs.Trigger ref={monstersTab} value="monsters">
          Monsters ({book.monsterCount})
        </Tabs.Trigger>
        <Tabs.Trigger ref={spellsTab} value="spells">
          Spells ({book.spellCount})
        </Tabs.Trigger>
        <Tabs.Trigger ref={itemsTab} value="items">
          Items ({book.itemCount})
        </Tabs.Trigger>
      </Tabs.List>
      <Box pt="4">
        <Tabs.Content value="monsters">
          <BookMonstersSection
            bookId={book.id}
            canRemove={canRemove}
            onDirectionToggle={() => {
              toggleDirection('monsters');
            }}
            onSearchChange={(value) => {
              patch('monsters', { search: value });
            }}
            onSortColumnChange={(value) => {
              patch('monsters', { sortColumn: value });
            }}
            search={filters.monsters.search}
            sortColumn={filters.monsters.sortColumn}
            sortDirection={filters.monsters.sortDirection}
            tabRef={monstersTab}
          />
        </Tabs.Content>
        <Tabs.Content value="spells">
          <BookSpellsSection
            bookId={book.id}
            canRemove={canRemove}
            onDirectionToggle={() => {
              toggleDirection('spells');
            }}
            onSearchChange={(value) => {
              patch('spells', { search: value });
            }}
            onSortColumnChange={(value) => {
              patch('spells', { sortColumn: value });
            }}
            search={filters.spells.search}
            sortColumn={filters.spells.sortColumn}
            sortDirection={filters.spells.sortDirection}
            tabRef={spellsTab}
          />
        </Tabs.Content>
        <Tabs.Content value="items">
          <BookItemsSection
            bookId={book.id}
            canRemove={canRemove}
            onDirectionToggle={() => {
              toggleDirection('items');
            }}
            onSearchChange={(value) => {
              patch('items', { search: value });
            }}
            onSortColumnChange={(value) => {
              patch('items', { sortColumn: value });
            }}
            search={filters.items.search}
            sortColumn={filters.items.sortColumn}
            sortDirection={filters.items.sortDirection}
            tabRef={itemsTab}
          />
        </Tabs.Content>
      </Box>
    </Tabs.Root>
  );
}
