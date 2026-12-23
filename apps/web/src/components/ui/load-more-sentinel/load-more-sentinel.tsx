import { useIntersectionObserver } from '@goodnight-dev/react-hooks';
import type { ReactElement } from 'react';
import { useEffect } from 'react';

import styles from './load-more-sentinel.module.css';

// starts the next page before the reader reaches the end
const ROOT_MARGIN = '200px';

interface LoadMoreSentinelProps {
  readonly hasMore: boolean;
  readonly isLoading: boolean;
  readonly onLoadMore: () => void;
}

export function LoadMoreSentinel({
  hasMore,
  isLoading,
  onLoadMore,
}: Readonly<LoadMoreSentinelProps>): ReactElement | null {
  const [ref, entry] = useIntersectionObserver<HTMLDivElement>({
    rootMargin: ROOT_MARGIN,
  });
  const isNearEnd = entry?.isIntersecting === true;

  useEffect(() => {
    if (isNearEnd && hasMore && !isLoading) {
      onLoadMore();
    }
  }, [hasMore, isLoading, isNearEnd, onLoadMore]);

  // gone while a page loads, so each landing mounts a fresh one that measures
  // where the new rows left it; a stale "in view" from before can't refetch
  return isLoading ? null : (
    <div aria-hidden="true" className={styles['sentinel']} ref={ref} />
  );
}
