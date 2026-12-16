import { useDebouncedValue } from '@goodnight-dev/react-hooks';
import { capitalize } from '@goodnight-dev/string';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { RefObject } from 'react';

import { paths } from '@/config/paths';
import {
  type Edition,
  getEditionOption,
  withDetailEdition,
} from '@/constants/editions';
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
  return option ? [{ label: option.label, color: option.badgeColor }] : [];
}

const REMOVE_ERROR_MESSAGE =
  'Could not remove that from the book. Please try again.';

// Filter state is owned by BookContents and passed in, so it survives the tab
// unmount/remount that Radix does on switch.
interface SectionProps {
  readonly bookId: string;
  // false for a book the viewer can only read
  readonly canRemove: boolean;
  readonly search: string;
  readonly sortColumn: string;
  readonly sortDirection: SortDirection;
  readonly onSearchChange: (value: string) => void;
  readonly onSortColumnChange: (value: string) => void;
  readonly onDirectionToggle: () => void;
  // the section's tab, which takes focus once its last entry is removed
  readonly tabRef: RefObject<HTMLButtonElement | null>;
}

export function BookMonstersSection({
  bookId,
  canRemove,
  search,
  sortColumn,
  sortDirection,
  onSearchChange,
  onSortColumnChange,
  onDirectionToggle,
  tabRef,
}: Readonly<SectionProps>) {
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const removeMutation = useRemoveContentFromBook();
  const query = useInfiniteQuery(
    getBookMonstersInfiniteQueryOptions(bookId, {
      search: debouncedSearch || undefined,
      orderBy: `${sortColumn}:${sortDirection}`,
    }),
  );
  const rows: BookContentRowData[] = (
    query.data?.pages.flatMap((page) => page.data) ?? []
  ).map((monster) => ({
    key: monster.id,
    id: monster.id,
    name: monster.name,
    href: withDetailEdition(
      `${paths.monsterDetail.getHref(monster.slug)}?fromBook=${bookId}`,
      monster.edition,
    ),
    badges: [
      { label: capitalize(monster.monsterType ?? 'Unknown') },
      { label: `CR ${monster.challengeRating}` },
      ...editionBadges(monster.edition),
    ],
  }));

  return (
    <BookContentSection
      emptyLabel="No monsters in this book yet."
      fallbackRef={tabRef}
      list={{
        rows,
        isLoading: query.isLoading,
        isError: query.isError,
        errorMessage: query.error?.message,
        hasNextPage: query.hasNextPage,
        isFetchingNextPage: query.isFetchingNextPage,
        onLoadMore: () => void query.fetchNextPage(),
      }}
      {...(canRemove && {
        onRemoveRow: (contentId: string) => {
          removeMutation.mutate(
            { bookId, contentType: 'monster', contentId },
            {
              onError: () => {
                notify.error(REMOVE_ERROR_MESSAGE);
              },
            },
          );
        },
      })}
      search={{
        value: search,
        placeholder: 'Search monsters...',
        hasActiveQuery: debouncedSearch.trim() !== '',
        onChange: onSearchChange,
      }}
      sort={{
        column: sortColumn,
        direction: sortDirection,
        options: MONSTER_SORT_OPTIONS,
        onColumnChange: onSortColumnChange,
        onDirectionToggle,
      }}
      title="Monsters"
    />
  );
}

export function BookSpellsSection({
  bookId,
  canRemove,
  search,
  sortColumn,
  sortDirection,
  onSearchChange,
  onSortColumnChange,
  onDirectionToggle,
  tabRef,
}: Readonly<SectionProps>) {
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const removeMutation = useRemoveContentFromBook();
  const query = useInfiniteQuery(
    getBookSpellsInfiniteQueryOptions(bookId, {
      search: debouncedSearch || undefined,
      orderBy: `${sortColumn}:${sortDirection}`,
    }),
  );
  const rows: BookContentRowData[] = (
    query.data?.pages.flatMap((page) => page.data) ?? []
  ).map((spell) => ({
    key: spell.id,
    id: spell.id,
    name: spell.name,
    href: withDetailEdition(
      `${paths.spellDetail.getHref(spell.slug)}?fromBook=${bookId}`,
      spell.edition,
    ),
    badges: [
      { label: capitalize(spell.school ?? 'Unknown') },
      { label: formatSpellLevel(spell.level) },
      ...editionBadges(spell.edition),
    ],
  }));

  return (
    <BookContentSection
      emptyLabel="No spells in this book yet."
      fallbackRef={tabRef}
      list={{
        rows,
        isLoading: query.isLoading,
        isError: query.isError,
        errorMessage: query.error?.message,
        hasNextPage: query.hasNextPage,
        isFetchingNextPage: query.isFetchingNextPage,
        onLoadMore: () => void query.fetchNextPage(),
      }}
      {...(canRemove && {
        onRemoveRow: (contentId: string) => {
          removeMutation.mutate(
            { bookId, contentType: 'spell', contentId },
            {
              onError: () => {
                notify.error(REMOVE_ERROR_MESSAGE);
              },
            },
          );
        },
      })}
      search={{
        value: search,
        placeholder: 'Search spells...',
        hasActiveQuery: debouncedSearch.trim() !== '',
        onChange: onSearchChange,
      }}
      sort={{
        column: sortColumn,
        direction: sortDirection,
        options: SPELL_SORT_OPTIONS,
        onColumnChange: onSortColumnChange,
        onDirectionToggle,
      }}
      title="Spells"
    />
  );
}

export function BookItemsSection({
  bookId,
  canRemove,
  search,
  sortColumn,
  sortDirection,
  onSearchChange,
  onSortColumnChange,
  onDirectionToggle,
  tabRef,
}: Readonly<SectionProps>) {
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  const removeMutation = useRemoveContentFromBook();
  const query = useInfiniteQuery(
    getBookItemsInfiniteQueryOptions(bookId, {
      search: debouncedSearch || undefined,
      orderBy: `${sortColumn}:${sortDirection}`,
    }),
  );
  const rows: BookContentRowData[] = (
    query.data?.pages.flatMap((page) => page.data) ?? []
  ).map((item) => {
    const rarity = getRarityOption(item.rarity);
    return {
      key: item.id,
      id: item.id,
      name: item.name,
      href: withDetailEdition(
        `${paths.itemDetail.getHref(item.slug)}?fromBook=${bookId}`,
        item.edition,
      ),
      badges: [
        { label: getItemCategoryLabel(item.itemCategory) },
        ...(rarity ? [{ label: rarity.label, color: rarity.badgeColor }] : []),
        ...editionBadges(item.edition),
      ],
    };
  });

  return (
    <BookContentSection
      emptyLabel="No items in this book yet."
      fallbackRef={tabRef}
      list={{
        rows,
        isLoading: query.isLoading,
        isError: query.isError,
        errorMessage: query.error?.message,
        hasNextPage: query.hasNextPage,
        isFetchingNextPage: query.isFetchingNextPage,
        onLoadMore: () => void query.fetchNextPage(),
      }}
      {...(canRemove && {
        onRemoveRow: (contentId: string) => {
          removeMutation.mutate(
            { bookId, contentType: 'item', contentId },
            {
              onError: () => {
                notify.error(REMOVE_ERROR_MESSAGE);
              },
            },
          );
        },
      })}
      search={{
        value: search,
        placeholder: 'Search items...',
        hasActiveQuery: debouncedSearch.trim() !== '',
        onChange: onSearchChange,
      }}
      sort={{
        column: sortColumn,
        direction: sortDirection,
        options: ITEM_SORT_OPTIONS,
        onColumnChange: onSortColumnChange,
        onDirectionToggle,
      }}
      title="Items"
    />
  );
}
