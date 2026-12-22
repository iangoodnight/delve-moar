import { queryOptions } from '@tanstack/react-query';
import { describe, expect, expectTypeOf, it } from 'vitest';

import type { QueryConfig } from '../react-query';
import { queryConfig } from '../react-query';

const FIVE_MINUTES_MS = 300_000;

function factory(slug: string) {
  return queryOptions({
    queryFn: async () => {
      await Promise.resolve();
      return { slug };
    },
    queryKey: ['x', slug] as const,
  });
}

describe('queryConfig', () => {
  it('exposes the expected query defaults', () => {
    expect(queryConfig.queries).toStrictEqual({
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: FIVE_MINUTES_MS,
    });
  });
});

describe('QueryConfig', () => {
  it('accepts a queryOptions factory and preserves passthrough keys', () => {
    type Config = QueryConfig<typeof factory>;

    expectTypeOf(factory).toBeFunction();
    expectTypeOf<Config>().toHaveProperty('staleTime');
    expectTypeOf<Config>().toHaveProperty('gcTime');
    expectTypeOf<Config>().not.toHaveProperty('queryKey');
    expectTypeOf<Config>().not.toHaveProperty('queryFn');
  });
});
