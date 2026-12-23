import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

import type { Edition } from '@/constants/editions';
import { parseEdition } from '@/constants/editions';
import type { SpellFilters } from '@/features/spells/api';
import { usePreferredEdition } from '@/hooks/use-preferred-edition';

// the filters the URL holds, and the setters that change them
interface UseSpellFiltersResult {
  readonly filters: SpellFilters;
  readonly setEdition: (edition: Edition) => void;
  readonly setLevelMax: (levelMax: number | undefined) => void;
  readonly setLevelMin: (levelMin: number | undefined) => void;
  readonly setSchool: (school: string) => void;
  readonly setSearch: (search: string) => void;
}

export function useSpellFilters(): UseSpellFiltersResult {
  const [searchParams, setSearchParams] = useSearchParams();
  const preferredEdition = usePreferredEdition();

  const filters: SpellFilters = {
    edition: parseEdition(searchParams.get('edition')) ?? preferredEdition,
    levelMax: readNumber(searchParams.get('level_max')),
    levelMin: readNumber(searchParams.get('level_min')),
    school: searchParams.get('school') ?? undefined,
    search: searchParams.get('search') ?? undefined,
  };

  const setSearch = useCallback(
    (search: string) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (search) {
            next.set('search', search);
          } else {
            next.delete('search');
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setSchool = useCallback(
    (school: string) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (school) {
            next.set('school', school);
          } else {
            next.delete('school');
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setLevelMin = useCallback(
    (levelMin: number | undefined) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (levelMin === undefined) {
            next.delete('level_min');
          } else {
            next.set('level_min', String(levelMin));
            // Keep level_max >= level_min: bump the other bound if it would invert.
            const currentMax = readNumber(previous.get('level_max'));
            if (currentMax !== undefined && currentMax < levelMin) {
              next.set('level_max', String(levelMin));
            }
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setLevelMax = useCallback(
    (levelMax: number | undefined) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (levelMax === undefined) {
            next.delete('level_max');
          } else {
            next.set('level_max', String(levelMax));
            // Keep level_min <= level_max: bump the other bound if it would invert.
            const currentMin = readNumber(previous.get('level_min'));
            if (currentMin !== undefined && currentMin > levelMax) {
              next.set('level_min', String(levelMax));
            }
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setEdition = useCallback(
    (edition: Edition) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.set('edition', edition);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  return {
    filters,
    setEdition,
    setLevelMax,
    setLevelMin,
    setSchool,
    setSearch,
  };
}

function readNumber(value: string | null): number | undefined {
  if (value === null || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}
