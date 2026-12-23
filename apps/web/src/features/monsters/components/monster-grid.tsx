import { useInfiniteQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';

import { Callout } from '@/components/ui/callout';
import { Column, Grid, Row } from '@/components/ui/layout';
import { LoadMoreSentinel } from '@/components/ui/load-more-sentinel';
import { Spinner } from '@/components/ui/loading';
import { Paragraph } from '@/components/ui/typography';
import { getMonstersInfiniteQueryOptions } from '@/features/monsters/api';
import { useMonsterFilters } from '@/features/monsters/hooks';

import { MonsterCard } from './monster-card';
import { MonsterCardSkeleton } from './monster-card-skeleton';

const GRID_COLUMNS = 'repeat(auto-fill, minmax(28rem, 1fr))';
const SKELETON_COUNT = 8;

export function MonsterGrid(): ReactElement {
  const { filters } = useMonsterFilters();

  const {
    data,
    error,
    fetchNextPage,
    hasNextPage,
    isError,
    isFetchingNextPage,
    isLoading,
  } = useInfiniteQuery(getMonstersInfiniteQueryOptions(filters));

  if (isLoading) {
    return (
      <Grid aria-busy="true" columns={GRID_COLUMNS} gap="3">
        {Array.from({ length: SKELETON_COUNT }, (_, index) => (
          <MonsterCardSkeleton key={index} />
        ))}
      </Grid>
    );
  }

  if (isError) {
    return (
      <Callout.Root color="red" role="alert">
        <Callout.Text>Could not load monsters. {error.message}</Callout.Text>
      </Callout.Root>
    );
  }

  const monsters = data?.pages.flatMap((page) => page.data) ?? [];

  if (monsters.length === 0) {
    return (
      <Callout.Root>
        <Callout.Text>
          No monsters found. Try adjusting your filters?
        </Callout.Text>
      </Callout.Root>
    );
  }

  return (
    <Column gap="3">
      <Grid columns={GRID_COLUMNS} gap="3">
        {monsters.map((monster) => (
          <MonsterCard key={monster.slug} monster={monster} />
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
          <Paragraph>Loading more monsters...</Paragraph>
        </Row>
      )}
    </Column>
  );
}
