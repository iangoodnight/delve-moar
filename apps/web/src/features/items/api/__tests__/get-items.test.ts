import { describe, expect, it } from 'vitest';

import type { ItemListResponse } from '../get-items';
import { getItemsInfiniteQueryOptions } from '../get-items';

const PAGE_SIZE = 20;

function makePage(count: number, offset: number): ItemListResponse {
  return {
    data: [],
    metadata: {
      links: { next: null, prev: null },
      resultset: { count, limit: PAGE_SIZE, offset },
    },
  };
}

describe('getItemsInfiniteQueryOptions', () => {
  it('keys the cache by filter object', () => {
    const options = getItemsInfiniteQueryOptions({
      category: 'weapon',
      edition: '2024',
      rarity: 'rare',
      search: 'sword',
    });
    expect(options.queryKey).toStrictEqual([
      'items',
      'list',
      { category: 'weapon', edition: '2024', rarity: 'rare', search: 'sword' },
    ]);
  });

  it('starts pagination at offset 0', () => {
    const options = getItemsInfiniteQueryOptions({ edition: '2014' });
    expect(options.initialPageParam).toBe(0);
  });

  it('returns the next offset when more records exist', () => {
    const options = getItemsInfiniteQueryOptions({ edition: '2014' });
    const lastPage = makePage(PAGE_SIZE + 1, 0);
    const next = options.getNextPageParam(lastPage, [lastPage], 0, [0]);
    expect(next).toBe(PAGE_SIZE);
  });

  it('returns undefined when the resultset is exhausted', () => {
    const options = getItemsInfiniteQueryOptions({ edition: '2014' });
    const lastPage = makePage(PAGE_SIZE, 0);
    const next = options.getNextPageParam(lastPage, [lastPage], 0, [0]);
    expect(next).toBeUndefined();
  });

  it('returns undefined when count equals offset+limit exactly', () => {
    const options = getItemsInfiniteQueryOptions({ edition: '2014' });
    const lastPage = makePage(PAGE_SIZE + PAGE_SIZE, PAGE_SIZE);
    const next = options.getNextPageParam(lastPage, [lastPage], PAGE_SIZE, [
      0,
      PAGE_SIZE,
    ]);
    expect(next).toBeUndefined();
  });
});
