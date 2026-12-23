import { useDebouncedValue } from '@goodnight-dev/react-hooks';
import { capitalize } from '@goodnight-dev/string';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { ReactElement, RefObject } from 'react';

import { paths } from '@/config/paths';
import type { Edition } from '@/constants/editions';
import { getEditionOption, withDetailEdition } from '@/constants/editions';
import { getItemCategoryLabel } from '@/constants/item-categories';
import { getRarityOption } from '@/constants/item-rarities';
import { notify } from '@/lib/notifications';
import { formatSpellLevel } from '@/utils/format';

import { useRemoveContentFromBook } from '../api/content-membership';
import {
  getBookItemsInfiniteQueryOptions,
  getBookMonstersInfiniteQueryOptions,
  getBookSpellsInfiniteQueryOptions,
} from '../api/get-book-contents';
import type { SortDirection } from '../constants';
import {
  ITEM_SORT_OPTIONS,
  MONSTER_SORT_OPTIONS,
  SPELL_SORT_OPTIONS,
} from '../constants';

import type { BookContentBadge, BookContentRowData } from './book-content-row';
import { BookContentSection } from './book-content-section';

const SEARCH_DEBOUNCE_MS = 300;

// a book can hold both editions, so every row says which it is
function editionBadges(edition: Edition | null): BookContentBadge[] {
  const option = getEditionOption(edition);
  return option ? [{ color: option.badgeColor, label: option.label }] : [];
}

const REMOVE_ERROR_MESSAGE =
  'Could not remove that from the book. Please try again.';

// Filter state is owned by BookContents and passed in, so it survives the tab
// unmount/remount that Radix does on switch.
interface SectionProps {
  readonly bookId: string;
  // false for a book the viewer can only read
  readonly canRemove: boolean;
  readonly onDirectionToggle: () => void;
  readonly onSearchChange: (value: string) => void;
  readonly onSortColumnChange: (value: string) => void;
  readonly search: string;
  readonly sortColumn: string;
  readonly sortDirection: SortDirection;
  // the section's tab, which takes focus once its last entry is removed
  readonly tabRef: RefObject<HTMLButtonElement | null>;
}

export function BookItemsSection({
  bookId,
  canRemove,
  onDirectionToggle,
  onSearchChange,
  onSortColumnChange,
  search,
  sortColumn,
  sortDirection,
  tabRef,
}: Readonly<SectionProps>): ReactElement {
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const contentRemoval = useRemoveContentFromBook();
  const query = useInfiniteQuery(
    getBookItemsInfiniteQueryOptions(bookId, {
      orderBy: `${sortColumn}:${sortDirection}`,
      search: debouncedSearch || undefined,
    }),
  );
  const { fetchNextPage } = query;
  const rows: BookContentRowData[] = (
    query.data?.pages.flatMap((page) => page.data) ?? []
  ).map((item) => {
    const rarity = getRarityOption(item.rarity);
    return {
      badges: [
        { label: getItemCategoryLabel(item.itemCategory) },
        ...(rarity ? [{ color: rarity.badgeColor, label: rarity.label }] : []),
        ...editionBadges(item.edition),
      ],
      href: withDetailEdition(
        `${paths.itemDetail.getHref(item.slug)}?fromBook=${bookId}`,
        item.edition,
      ),
      id: item.id,
      key: item.id,
      name: item.name,
    };
  });

  return (
    <BookContentSection
      emptyLabel="No items in this book yet."
      fallbackRef={tabRef}
      list={{
        errorMessage: query.error?.message,
        hasNextPage: query.hasNextPage,
        isError: query.isError,
        isFetchingNextPage: query.isFetchingNextPage,
        isLoading: query.isLoading,
        onLoadMore: () => {
          fetchNextPage();
        },
        rows,
      }}
      {...(canRemove && {
        onRemoveRow: (contentId: string) => {
          contentRemoval.mutate(
            { bookId, contentId, contentType: 'item' },
            {
              onError: () => {
                notify.error(REMOVE_ERROR_MESSAGE);
              },
            },
          );
        },
      })}
      search={{
        hasActiveQuery: debouncedSearch.trim() !== '',
        onChange: onSearchChange,
        placeholder: 'Search items...',
        value: search,
      }}
      sort={{
        column: sortColumn,
        direction: sortDirection,
        onColumnChange: onSortColumnChange,
        onDirectionToggle,
        options: ITEM_SORT_OPTIONS,
      }}
      title="Items"
    />
  );
}

export function BookMonstersSection({
  bookId,
  canRemove,
  onDirectionToggle,
  onSearchChange,
  onSortColumnChange,
  search,
  sortColumn,
  sortDirection,
  tabRef,
}: Readonly<SectionProps>): ReactElement {
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const contentRemoval = useRemoveContentFromBook();
  const query = useInfiniteQuery(
    getBookMonstersInfiniteQueryOptions(bookId, {
      orderBy: `${sortColumn}:${sortDirection}`,
      search: debouncedSearch || undefined,
    }),
  );
  const { fetchNextPage } = query;
  const rows: BookContentRowData[] = (
    query.data?.pages.flatMap((page) => page.data) ?? []
  ).map((monster) => ({
    badges: [
      { label: capitalize(monster.monsterType ?? 'Unknown') },
      { label: `CR ${monster.challengeRating}` },
      ...editionBadges(monster.edition),
    ],
    href: withDetailEdition(
      `${paths.monsterDetail.getHref(monster.slug)}?fromBook=${bookId}`,
      monster.edition,
    ),
    id: monster.id,
    key: monster.id,
    name: monster.name,
  }));

  return (
    <BookContentSection
      emptyLabel="No monsters in this book yet."
      fallbackRef={tabRef}
      list={{
        errorMessage: query.error?.message,
        hasNextPage: query.hasNextPage,
        isError: query.isError,
        isFetchingNextPage: query.isFetchingNextPage,
        isLoading: query.isLoading,
        onLoadMore: () => {
          fetchNextPage();
        },
        rows,
      }}
      {...(canRemove && {
        onRemoveRow: (contentId: string) => {
          contentRemoval.mutate(
            { bookId, contentId, contentType: 'monster' },
            {
              onError: () => {
                notify.error(REMOVE_ERROR_MESSAGE);
              },
            },
          );
        },
      })}
      search={{
        hasActiveQuery: debouncedSearch.trim() !== '',
        onChange: onSearchChange,
        placeholder: 'Search monsters...',
        value: search,
      }}
      sort={{
        column: sortColumn,
        direction: sortDirection,
        onColumnChange: onSortColumnChange,
        onDirectionToggle,
        options: MONSTER_SORT_OPTIONS,
      }}
      title="Monsters"
    />
  );
}

export function BookSpellsSection({
  bookId,
  canRemove,
  onDirectionToggle,
  onSearchChange,
  onSortColumnChange,
  search,
  sortColumn,
  sortDirection,
  tabRef,
}: Readonly<SectionProps>): ReactElement {
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const contentRemoval = useRemoveContentFromBook();
  const query = useInfiniteQuery(
    getBookSpellsInfiniteQueryOptions(bookId, {
      orderBy: `${sortColumn}:${sortDirection}`,
      search: debouncedSearch || undefined,
    }),
  );
  const { fetchNextPage } = query;
  const rows: BookContentRowData[] = (
    query.data?.pages.flatMap((page) => page.data) ?? []
  ).map((spell) => ({
    badges: [
      { label: capitalize(spell.school ?? 'Unknown') },
      { label: formatSpellLevel(spell.level) },
      ...editionBadges(spell.edition),
    ],
    href: withDetailEdition(
      `${paths.spellDetail.getHref(spell.slug)}?fromBook=${bookId}`,
      spell.edition,
    ),
    id: spell.id,
    key: spell.id,
    name: spell.name,
  }));

  return (
    <BookContentSection
      emptyLabel="No spells in this book yet."
      fallbackRef={tabRef}
      list={{
        errorMessage: query.error?.message,
        hasNextPage: query.hasNextPage,
        isError: query.isError,
        isFetchingNextPage: query.isFetchingNextPage,
        isLoading: query.isLoading,
        onLoadMore: () => {
          fetchNextPage();
        },
        rows,
      }}
      {...(canRemove && {
        onRemoveRow: (contentId: string) => {
          contentRemoval.mutate(
            { bookId, contentId, contentType: 'spell' },
            {
              onError: () => {
                notify.error(REMOVE_ERROR_MESSAGE);
              },
            },
          );
        },
      })}
      search={{
        hasActiveQuery: debouncedSearch.trim() !== '',
        onChange: onSearchChange,
        placeholder: 'Search spells...',
        value: search,
      }}
      sort={{
        column: sortColumn,
        direction: sortDirection,
        onColumnChange: onSortColumnChange,
        onDirectionToggle,
        options: SPELL_SORT_OPTIONS,
      }}
      title="Spells"
    />
  );
}
