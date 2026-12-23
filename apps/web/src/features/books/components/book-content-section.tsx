import { useRemovalFocus } from '@goodnight-dev/react-hooks';
import {
  SortAscendingIcon,
  SortDescendingIcon,
  XIcon,
} from '@phosphor-icons/react';
import type { ReactElement, RefObject } from 'react';
import { useState } from 'react';

import { IconButton } from '@/components/ui/button';
import { Callout } from '@/components/ui/callout';
import { ConfirmDestructive } from '@/components/ui/confirm-destructive';
import { Box, Column, Row } from '@/components/ui/layout';
import { LoadMoreSentinel } from '@/components/ui/load-more-sentinel';
import { Spinner } from '@/components/ui/loading';
import { SearchField } from '@/components/ui/search-field';
import { Select } from '@/components/ui/select';
import { Text } from '@/components/ui/typography';

import type { BookSortOption, SortDirection } from '../constants';

import type { BookContentRowData } from './book-content-row';
import { BookContentRow } from './book-content-row';
import styles from './book-content-section.module.css';

interface BookContentSectionProps {
  readonly emptyLabel: string;
  // takes focus once the last row is removed
  readonly fallbackRef: RefObject<HTMLElement | null>;
  readonly list: ListState;
  // left out for a book the viewer can only read, so rows offer no remove
  readonly onRemoveRow?: (id: string) => void;
  readonly search: SearchControl;
  readonly sort: SortControl;
  // lower-cased into the copy; the tab supplies the visible label.
  readonly title: string;
}

interface ListState {
  readonly errorMessage: string | undefined;
  readonly hasNextPage: boolean;
  readonly isError: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isLoading: boolean;
  readonly onLoadMore: () => void;
  readonly rows: readonly BookContentRowData[];
}

interface ListStatusProps {
  readonly emptyLabel: string;
  readonly errorMessage: string | undefined;
  readonly hasActiveQuery: boolean;
  readonly isEmpty: boolean;
  readonly isError: boolean;
  readonly isLoading: boolean;
  readonly lowerTitle: string;
}

interface SearchControl {
  // the debounced query is non-empty, so an empty result means "no matches".
  readonly hasActiveQuery: boolean;
  readonly onChange: (value: string) => void;
  readonly placeholder: string;
  readonly value: string;
}

interface SortControl {
  readonly column: string;
  readonly direction: SortDirection;
  readonly onColumnChange: (value: string) => void;
  readonly onDirectionToggle: () => void;
  readonly options: readonly BookSortOption[];
}

interface SortControlsProps {
  readonly lowerTitle: string;
  readonly sort: SortControl;
}

export function BookContentSection({
  emptyLabel,
  fallbackRef,
  list,
  onRemoveRow,
  search,
  sort,
  title,
}: Readonly<BookContentSectionProps>): ReactElement {
  const [pendingRemoval, setPendingRemoval] = useState<{
    id: string;
    key: string;
    name: string;
  } | null>(null);
  const {
    errorMessage,
    hasNextPage,
    isError,
    isFetchingNextPage,
    isLoading,
    onLoadMore,
    rows,
  } = list;
  const focus = useRemovalFocus(
    rows.map(({ key }) => key),
    fallbackRef,
  );
  const lowerTitle = title.toLowerCase();

  return (
    <Column gap="3">
      {/* wrap-reverse puts search below the sort controls on mobile, matching
          the browse pages; nowrap gives one row from sm up. */}
      <Row align="end" gap="3" wrap={{ initial: 'wrap-reverse', sm: 'nowrap' }}>
        <Box
          flexBasis={{ initial: '100%', sm: 'auto' }}
          flexGrow="1"
          minWidth="0"
        >
          <SearchField
            aria-label={`Search ${lowerTitle}`}
            focusOnSlash
            onChange={search.onChange}
            placeholder={search.placeholder}
            value={search.value}
          />
        </Box>
        <SortControls lowerTitle={lowerTitle} sort={sort} />
      </Row>

      <Column aria-busy={isLoading} gap="3">
        <ListStatus
          emptyLabel={emptyLabel}
          errorMessage={errorMessage}
          hasActiveQuery={search.hasActiveQuery}
          isEmpty={rows.length === 0}
          isError={isError}
          isLoading={isLoading}
          lowerTitle={lowerTitle}
        />

        {rows.length > 0 && (
          <Column gap="2">
            {rows.map((row) => (
              <BookContentRow
                key={row.key}
                badges={row.badges}
                href={row.href}
                name={row.name}
                {...(onRemoveRow !== undefined && {
                  onRemove: () => {
                    setPendingRemoval({
                      id: row.id,
                      key: row.key,
                      name: row.name,
                    });
                  },
                  removeRef: focus.target(row.key),
                })}
              />
            ))}
          </Column>
        )}

        <LoadMoreSentinel
          hasMore={hasNextPage}
          isLoading={isFetchingNextPage}
          onLoadMore={onLoadMore}
        />

        {isFetchingNextPage && (
          <Row justify="center" py="2">
            <Spinner />
          </Row>
        )}
      </Column>

      {onRemoveRow !== undefined && (
        <ConfirmDestructive
          confirmText={
            <>
              <XIcon aria-hidden="true" weight="bold" /> Remove
            </>
          }
          description={
            <Text>
              Remove <Text weight="bold">{pendingRemoval?.name}</Text> from this
              book? It stays in your account.
            </Text>
          }
          maxWidth="28rem"
          onConfirm={() => {
            if (pendingRemoval) {
              focus.removing(pendingRemoval.key);
              onRemoveRow(pendingRemoval.id);
            }
            setPendingRemoval(null);
          }}
          onOpenChange={(next) => {
            if (!next) {
              setPendingRemoval(null);
            }
          }}
          open={pendingRemoval !== null}
          title="Remove from book?"
        />
      )}
    </Column>
  );
}

// what the list shows in place of rows: a spinner, the error, or why it is empty
function ListStatus({
  emptyLabel,
  errorMessage,
  hasActiveQuery,
  isEmpty,
  isError,
  isLoading,
  lowerTitle,
}: Readonly<ListStatusProps>) {
  return (
    <>
      {isLoading && (
        <Row justify="center" py="4">
          <Spinner size="3" />
        </Row>
      )}
      {isError && (
        <Callout.Root color="red" role="alert">
          <Callout.Text>
            Could not load {lowerTitle}. {errorMessage}
          </Callout.Text>
        </Callout.Root>
      )}
      {!isLoading && !isError && isEmpty && (
        <Callout.Root color="gray">
          <Callout.Text>
            {hasActiveQuery
              ? `No ${lowerTitle} match your search.`
              : emptyLabel}
          </Callout.Text>
        </Callout.Root>
      )}
    </>
  );
}

// the sort column and the direction toggle
function SortControls({ lowerTitle, sort }: Readonly<SortControlsProps>) {
  const isAscending = sort.direction === 'asc';
  return (
    <Row flexBasis={{ initial: '100%', sm: 'auto' }} flexShrink="0" gap="2">
      <Box
        flexGrow={{ initial: '1', sm: '0' }}
        width={{ initial: 'auto', sm: '14rem' }}
      >
        <Select.Root onValueChange={sort.onColumnChange} value={sort.column}>
          <Select.Trigger
            aria-label={`Sort ${lowerTitle} by`}
            className={styles['sort-trigger']}
          />
          <Select.Content>
            {sort.options.map((option) => (
              <Select.Item key={option.value} value={option.value}>
                {option.label}
              </Select.Item>
            ))}
          </Select.Content>
        </Select.Root>
      </Box>
      <IconButton
        aria-label={`Sort direction: ${isAscending ? 'ascending' : 'descending'}`}
        onClick={sort.onDirectionToggle}
        variant="surface"
      >
        {isAscending ? (
          <SortAscendingIcon aria-hidden="true" />
        ) : (
          <SortDescendingIcon aria-hidden="true" />
        )}
      </IconButton>
    </Row>
  );
}
