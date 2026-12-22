import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { TestAuthProviders } from '@/testing/auth-providers';

import { useSpellFilters } from '../use-spell-filters';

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

describe('useSpellFilters — URL parsing', () => {
  it('parses the search param', () => {
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells?search=fire'),
    });
    expect(result.current.filters.search).toBe('fire');
  });

  it('parses the school param', () => {
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells?school=evocation'),
    });
    expect(result.current.filters.school).toBe('evocation');
  });

  it('parses level_min and level_max as numbers', () => {
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells?level_min=1&level_max=5'),
    });
    expect(result.current.filters).toMatchObject({ levelMax: 5, levelMin: 1 });
  });

  it('treats absent params as undefined', () => {
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells'),
    });
    expect(result.current.filters.search).toBeUndefined();
    expect(result.current.filters.school).toBeUndefined();
    expect(result.current.filters.levelMin).toBeUndefined();
    expect(result.current.filters.levelMax).toBeUndefined();
  });

  it('treats non-numeric level values as undefined', () => {
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells?level_min=abc'),
    });
    expect(result.current.filters.levelMin).toBeUndefined();
  });
});

describe('useSpellFilters — setters', () => {
  it('setSearch writes and clears the search param', () => {
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells'),
    });

    act(() => {
      result.current.setSearch('fire');
    });
    expect(result.current.filters.search).toBe('fire');

    act(() => {
      result.current.setSearch('');
    });
    expect(result.current.filters.search).toBeUndefined();
  });

  it('setSchool writes and clears the school param', () => {
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells'),
    });

    act(() => {
      result.current.setSchool('evocation');
    });
    expect(result.current.filters.school).toBe('evocation');

    act(() => {
      result.current.setSchool('');
    });
    expect(result.current.filters.school).toBeUndefined();
  });

  it('setLevelMin writes and clears the level_min param', () => {
    const levelMin = 2;
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells'),
    });

    act(() => {
      result.current.setLevelMin(levelMin);
    });
    expect(result.current.filters.levelMin).toBe(levelMin);

    act(() => {
      result.current.setLevelMin(undefined);
    });
    expect(result.current.filters.levelMin).toBeUndefined();
  });

  it('setLevelMax writes and clears the level_max param', () => {
    const levelMax = 7;
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells'),
    });

    act(() => {
      result.current.setLevelMax(levelMax);
    });
    expect(result.current.filters.levelMax).toBe(levelMax);

    act(() => {
      result.current.setLevelMax(undefined);
    });
    expect(result.current.filters.levelMax).toBeUndefined();
  });

  it('setLevelMin bumps level_max up when the new min would exceed it', () => {
    const levelMin = 5;
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells?level_min=1&level_max=3'),
    });

    act(() => {
      result.current.setLevelMin(levelMin);
    });
    expect(result.current.filters).toMatchObject({
      levelMax: levelMin,
      levelMin,
    });
  });

  it('setLevelMax bumps level_min down when the new max would be below it', () => {
    const levelMax = 2;
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells?level_min=4&level_max=7'),
    });

    act(() => {
      result.current.setLevelMax(levelMax);
    });
    expect(result.current.filters).toMatchObject({
      levelMax,
      levelMin: levelMax,
    });
  });

  it('setLevelMin leaves level_max alone when the new min is at or below it', () => {
    const levelMin = 3;
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells?level_min=1&level_max=5'),
    });

    act(() => {
      result.current.setLevelMin(levelMin);
    });
    expect(result.current.filters).toMatchObject({ levelMax: 5, levelMin });
  });
});

describe('useSpellFilters — edition', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('reads the edition from the URL', () => {
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells?edition=2024'),
    });
    expect(result.current.filters.edition).toBe('2024');
  });

  it("falls back to the viewer's remembered edition", () => {
    localStorage.setItem('delve-moar:edition', JSON.stringify('2024'));
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells?edition=bogus'),
    });
    expect(result.current.filters.edition).toBe('2024');
  });

  it('setEdition writes the edition to the URL', () => {
    const { result } = renderHook(() => useSpellFilters(), {
      wrapper: makeWrapper('/spells'),
    });
    expect(result.current.filters.edition).toBe('2014');

    act(() => {
      result.current.setEdition('2024');
    });
    expect(result.current.filters.edition).toBe('2024');
  });
});
