import { useInfiniteQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';

import { Callout } from '@/components/ui/callout';
import { Column, Grid, Row } from '@/components/ui/layout';
import { LoadMoreSentinel } from '@/components/ui/load-more-sentinel';
import { Spinner } from '@/components/ui/loading';
import { Paragraph } from '@/components/ui/typography';
import { getItemsInfiniteQueryOptions } from '@/features/items/api';
import { useItemFilters } from '@/features/items/hooks';

import { ItemCard } from './item-card';
import { ItemCardSkeleton } from './item-card-skeleton';

const GRID_COLUMNS = 'repeat(auto-fill, minmax(28rem, 1fr))';
const SKELETON_COUNT = 8;

export function ItemGrid(): ReactElement {
  const { filters } = useItemFilters();

  const {
    data,
    error,
    fetchNextPage,
    hasNextPage,
    isError,
    isFetchingNextPage,
    isLoading,
  } = useInfiniteQuery(getItemsInfiniteQueryOptions(filters));

  if (isLoading) {
    return (
      <Grid aria-busy="true" columns={GRID_COLUMNS} gap="3">
        {Array.from({ length: SKELETON_COUNT }, (_, index) => (
          <ItemCardSkeleton key={index} />
        ))}
      </Grid>
    );
  }

  if (isError) {
    return (
      <Callout.Root color="red" role="alert">
        <Callout.Text>Could not load items. {error.message}</Callout.Text>
      </Callout.Root>
    );
  }

  const items = data?.pages.flatMap((page) => page.data) ?? [];

  if (items.length === 0) {
    return (
      <Callout.Root>
        <Callout.Text>No items found. Try adjusting your filters?</Callout.Text>
      </Callout.Root>
    );
  }

  return (
    <Column gap="3">
      <Grid columns={GRID_COLUMNS} gap="3">
        {items.map((item) => (
          <ItemCard key={item.slug} item={item} />
        ))}
      </Grid>
      <LoadMoreSentinel
        hasMore={hasNextPage}
        isLoading={isFetchingNextPage}
        onLoadMore={() => {
          fetchNextPage();
        }}
      />
      {isFetchingNextPage && (
        <Row gap="2" justify="center" py="4">
          <Spinner />
          <Paragraph>Loading more items...</Paragraph>
        </Row>
      )}
    </Column>
  );
}
