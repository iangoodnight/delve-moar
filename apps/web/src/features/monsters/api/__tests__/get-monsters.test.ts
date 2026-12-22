import { describe, expect, it } from 'vitest';

import type { MonsterListResponse } from '../get-monsters';
import { getMonstersInfiniteQueryOptions } from '../get-monsters';

const PAGE_SIZE = 20;

function makePage(count: number, offset: number): MonsterListResponse {
  return {
    data: [],
    metadata: {
      links: { next: null, prev: null },
      resultset: { count, limit: PAGE_SIZE, offset },
    },
  };
}

describe('getMonstersInfiniteQueryOptions', () => {
  it('keys the cache by filter object', () => {
    const options = getMonstersInfiniteQueryOptions({
      edition: '2024',
      search: 'dragon',
      type: 'monstrosity',
    });
    expect(options.queryKey).toStrictEqual([
      'monsters',
      'list',
      { edition: '2024', search: 'dragon', type: 'monstrosity' },
    ]);
  });

  it('starts pagination at offset 0', () => {
    const options = getMonstersInfiniteQueryOptions({ edition: '2014' });
    expect(options.initialPageParam).toBe(0);
  });

  it('returns the next offset when more records exist', () => {
    const options = getMonstersInfiniteQueryOptions({ edition: '2014' });
    const lastPage = makePage(PAGE_SIZE + 1, 0);
    // TanStack Query passes (lastPage, allPages, lastPageParam, allPageParams);
    // our implementation only reads lastPage so the rest are placeholders.
    const next = options.getNextPageParam(lastPage, [lastPage], 0, [0]);
    expect(next).toBe(PAGE_SIZE);
  });

  it('returns undefined when the resultset is exhausted', () => {
    const options = getMonstersInfiniteQueryOptions({ edition: '2014' });
    const lastPage = makePage(PAGE_SIZE, 0);
    const next = options.getNextPageParam(lastPage, [lastPage], 0, [0]);
    expect(next).toBeUndefined();
  });

  it('returns undefined when the count equals offset+limit exactly', () => {
    // Boundary case — exactly one full page, no more records to fetch.
    const options = getMonstersInfiniteQueryOptions({ edition: '2014' });
    const lastPage = makePage(PAGE_SIZE + PAGE_SIZE, PAGE_SIZE);
    const next = options.getNextPageParam(lastPage, [lastPage], PAGE_SIZE, [
      0,
      PAGE_SIZE,
    ]);
    expect(next).toBeUndefined();
  });
});
