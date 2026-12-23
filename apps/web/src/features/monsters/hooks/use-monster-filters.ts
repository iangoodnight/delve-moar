import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

import type { Edition } from '@/constants/editions';
import { parseEdition } from '@/constants/editions';
import type { MonsterFilters } from '@/features/monsters/api';
import { usePreferredEdition } from '@/hooks/use-preferred-edition';

// the filters the URL holds, and the setters that change them
interface UseMonsterFiltersResult {
  readonly filters: MonsterFilters;
  readonly setCrMax: (crMax: number | undefined) => void;
  readonly setCrMin: (crMin: number | undefined) => void;
  readonly setEdition: (edition: Edition) => void;
  readonly setSearch: (search: string) => void;
  readonly setType: (type: string) => void;
}

export function useMonsterFilters(): UseMonsterFiltersResult {
  const [searchParams, setSearchParams] = useSearchParams();
  const preferredEdition = usePreferredEdition();

  const filters: MonsterFilters = {
    crMax: readNumber(searchParams.get('cr_max')),
    crMin: readNumber(searchParams.get('cr_min')),
    edition: parseEdition(searchParams.get('edition')) ?? preferredEdition,
    search: searchParams.get('search') ?? undefined,
    type: searchParams.get('type') ?? undefined,
  };

  const setSearch = useCallback(
    (search: string) => {
      setSearchParams((previous) => withParameter(previous, 'search', search), {
        replace: true,
      });
    },
    [setSearchParams],
  );

  const setType = useCallback(
    (type: string) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (type) {
            next.set('type', type);
          } else {
            next.delete('type');
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setCrMin = useCallback(
    (crMin: number | undefined) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (crMin === undefined) {
            next.delete('cr_min');
          } else {
            next.set('cr_min', String(crMin));
            // Keep cr_max >= cr_min: bump the other bound if it would invert.
            const currentMax = readNumber(previous.get('cr_max'));
            if (currentMax !== undefined && currentMax < crMin) {
              next.set('cr_max', String(crMin));
            }
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setCrMax = useCallback(
    (crMax: number | undefined) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (crMax === undefined) {
            next.delete('cr_max');
          } else {
            next.set('cr_max', String(crMax));
            // Keep cr_min <= cr_max: bump the other bound if it would invert.
            const currentMin = readNumber(previous.get('cr_min'));
            if (currentMin !== undefined && currentMin > crMax) {
              next.set('cr_min', String(crMax));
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
        (previous) => withParameter(previous, 'edition', edition),
        {
          replace: true,
        },
      );
    },
    [setSearchParams],
  );

  return {
    filters,
    setCrMax,
    setCrMin,
    setEdition,
    setSearch,
    setType,
  };
}

function readNumber(value: string | null): number | undefined {
  if (value === null || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function withParameter(
  previous: URLSearchParams,
  key: string,
  value: string | undefined,
): URLSearchParams {
  const next = new URLSearchParams(previous);
  if (value === undefined || value === '') {
    next.delete(key);
  } else {
    next.set(key, value);
  }
  return next;
}
