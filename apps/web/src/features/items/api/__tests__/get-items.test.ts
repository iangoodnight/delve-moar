import { describe, expect, it } from 'vitest';

import type { ItemListResponse } from '../get-items';
import { getItemsInfiniteQueryOptions } from '../get-items';

function makePage(
  count: number,
  offset: number,
  limit: number,
): ItemListResponse {
  return {
    data: [],
    metadata: {
      links: { next: null, prev: null },
      resultset: { count, limit, offset },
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
    expect(options.queryKey).toEqual([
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
    const lastPage = makePage(100, 0, 20);
    const next = options.getNextPageParam(lastPage, [lastPage], 0, [0]);
    expect(next).toBe(20);
  });

  it('returns undefined when the resultset is exhausted', () => {
    const options = getItemsInfiniteQueryOptions({ edition: '2014' });
    const lastPage = makePage(20, 0, 20);
    const next = options.getNextPageParam(lastPage, [lastPage], 0, [0]);
    expect(next).toBeUndefined();
  });

  it('returns undefined when count equals offset+limit exactly', () => {
    const options = getItemsInfiniteQueryOptions({ edition: '2014' });
    const lastPage = makePage(40, 20, 20);
    const next = options.getNextPageParam(lastPage, [lastPage], 20, [0, 20]);
    expect(next).toBeUndefined();
  });
});
