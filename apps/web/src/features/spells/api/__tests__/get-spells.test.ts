import { describe, expect, it } from 'vitest';

import type { SpellListResponse } from '../get-spells';
import { getSpellsInfiniteQueryOptions } from '../get-spells';

function makePage(
  count: number,
  offset: number,
  limit: number,
): SpellListResponse {
  return {
    data: [],
    metadata: {
      links: { next: null, prev: null },
      resultset: { count, limit, offset },
    },
  };
}

describe('getSpellsInfiniteQueryOptions', () => {
  it('keys the cache by filter object', () => {
    const options = getSpellsInfiniteQueryOptions({
      edition: '2024',
      school: 'evocation',
      search: 'fire',
    });
    expect(options.queryKey).toEqual([
      'spells',
      'list',
      { edition: '2024', school: 'evocation', search: 'fire' },
    ]);
  });

  it('starts pagination at offset 0', () => {
    const options = getSpellsInfiniteQueryOptions({ edition: '2014' });
    expect(options.initialPageParam).toBe(0);
  });

  it('returns the next offset when more records exist', () => {
    const options = getSpellsInfiniteQueryOptions({ edition: '2014' });
    const lastPage = makePage(100, 0, 20);
    const next = options.getNextPageParam(lastPage, [lastPage], 0, [0]);
    expect(next).toBe(20);
  });

  it('returns undefined when the resultset is exhausted', () => {
    const options = getSpellsInfiniteQueryOptions({ edition: '2014' });
    const lastPage = makePage(20, 0, 20);
    const next = options.getNextPageParam(lastPage, [lastPage], 0, [0]);
    expect(next).toBeUndefined();
  });

  it('returns undefined when count equals offset+limit exactly', () => {
    const options = getSpellsInfiniteQueryOptions({ edition: '2014' });
    const lastPage = makePage(40, 20, 20);
    const next = options.getNextPageParam(lastPage, [lastPage], 20, [0, 20]);
    expect(next).toBeUndefined();
  });
});
