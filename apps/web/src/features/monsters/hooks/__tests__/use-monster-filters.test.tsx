import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { TestAuthProviders } from '@/testing/auth-providers';

import { useMonsterFilters } from '../use-monster-filters';

function makeWrapper(initialEntry: string) {
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return (
      <TestAuthProviders>
        <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>
      </TestAuthProviders>
    );
  }
  return Wrapper;
}

// We verify setter behaviour by reading the hook's own derived `filters`
// object after the act().  That avoids a mutable outer reference (which the
// React Compiler rightly flags) and keeps the assertion close to how
// consumers actually observe state.

describe('useMonsterFilters — URL parsing', () => {
  it('parses the search param', () => {
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters?search=dragon'),
    });
    expect(result.current.filters.search).toBe('dragon');
  });

  it('parses the type param', () => {
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters?type=undead'),
    });
    expect(result.current.filters.type).toBe('undead');
  });

  it('parses cr_min and cr_max as numbers', () => {
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters?cr_min=2&cr_max=10'),
    });
    expect(result.current.filters).toMatchObject({ crMax: 10, crMin: 2 });
  });

  it('treats absent params as undefined', () => {
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters'),
    });
    expect(result.current.filters.search).toBeUndefined();
    expect(result.current.filters.type).toBeUndefined();
    expect(result.current.filters.crMin).toBeUndefined();
    expect(result.current.filters.crMax).toBeUndefined();
  });

  it('treats non-numeric cr values as undefined', () => {
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters?cr_min=abc'),
    });
    expect(result.current.filters.crMin).toBeUndefined();
  });
});

describe('useMonsterFilters — setters', () => {
  it('setSearch writes the search param', () => {
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters'),
    });

    act(() => {
      result.current.setSearch('dragon');
    });

    expect(result.current.filters.search).toBe('dragon');
  });

  it('setSearch with empty string deletes the search param', () => {
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters?search=dragon'),
    });

    act(() => {
      result.current.setSearch('');
    });

    expect(result.current.filters.search).toBeUndefined();
  });

  it('setType writes and clears the type param', () => {
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters'),
    });

    act(() => {
      result.current.setType('undead');
    });
    expect(result.current.filters.type).toBe('undead');

    act(() => {
      result.current.setType('');
    });
    expect(result.current.filters.type).toBeUndefined();
  });

  it('setCrMin writes and clears the cr_min param', () => {
    const crMin = 5;
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters'),
    });

    act(() => {
      result.current.setCrMin(crMin);
    });
    expect(result.current.filters.crMin).toBe(crMin);

    act(() => {
      result.current.setCrMin(undefined);
    });
    expect(result.current.filters.crMin).toBeUndefined();
  });

  it('setCrMax writes and clears the cr_max param', () => {
    const crMax = 20;
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters'),
    });

    act(() => {
      result.current.setCrMax(crMax);
    });
    expect(result.current.filters.crMax).toBe(crMax);

    act(() => {
      result.current.setCrMax(undefined);
    });
    expect(result.current.filters.crMax).toBeUndefined();
  });

  it('setCrMin bumps cr_max up when the new min would exceed it', () => {
    const crMin = 10;
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters?cr_min=2&cr_max=5'),
    });

    act(() => {
      result.current.setCrMin(crMin);
    });
    expect(result.current.filters).toMatchObject({ crMax: crMin, crMin });
  });

  it('setCrMax bumps cr_min down when the new max would be below it', () => {
    const crMax = 3;
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters?cr_min=8&cr_max=15'),
    });

    act(() => {
      result.current.setCrMax(crMax);
    });
    expect(result.current.filters).toMatchObject({ crMax, crMin: crMax });
  });

  it('setCrMin leaves cr_max alone when the new min is at or below it', () => {
    const crMin = 5;
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters?cr_min=2&cr_max=10'),
    });

    act(() => {
      result.current.setCrMin(crMin);
    });
    expect(result.current.filters).toMatchObject({ crMax: 10, crMin });
  });
});

describe('useMonsterFilters — edition', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('reads the edition from the URL', () => {
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters?edition=2024'),
    });
    expect(result.current.filters.edition).toBe('2024');
  });

  it("falls back to the viewer's remembered edition", () => {
    localStorage.setItem('delve-moar:edition', JSON.stringify('2024'));
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters?edition=bogus'),
    });
    expect(result.current.filters.edition).toBe('2024');
  });

  it('setEdition writes the edition to the URL', () => {
    const { result } = renderHook(() => useMonsterFilters(), {
      wrapper: makeWrapper('/monsters'),
    });
    expect(result.current.filters.edition).toBe('2014');

    act(() => {
      result.current.setEdition('2024');
    });
    expect(result.current.filters.edition).toBe('2024');
  });
});
