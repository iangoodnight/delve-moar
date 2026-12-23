import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

import type { Edition } from '@/constants/editions';
import { parseEdition } from '@/constants/editions';
import { isRarityCapable } from '@/constants/item-categories';
import type { ItemFilters } from '@/features/items/api';
import { usePreferredEdition } from '@/hooks/use-preferred-edition';

// the filters the URL holds, and the setters that change them
interface UseItemFiltersResult {
  readonly filters: ItemFilters;
  readonly setCategory: (category: string) => void;
  readonly setEdition: (edition: Edition) => void;
  readonly setRarity: (rarity: string) => void;
  readonly setSearch: (search: string) => void;
}

export function useItemFilters(): UseItemFiltersResult {
  const [searchParams, setSearchParams] = useSearchParams();
  const preferredEdition = usePreferredEdition();

  const filters: ItemFilters = {
    category: searchParams.get('item_category') ?? undefined,
    edition: parseEdition(searchParams.get('edition')) ?? preferredEdition,
    rarity: searchParams.get('rarity') ?? undefined,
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

  const setCategory = useCallback(
    (category: string) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (category) {
            next.set('item_category', category);
            // Mundane-only categories never carry a rarity; drop the
            // rarity filter so the user does not land on an empty list.
            if (!isRarityCapable(category)) {
              next.delete('rarity');
            }
          } else {
            next.delete('item_category');
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setRarity = useCallback(
    (rarity: string) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (rarity) {
            next.set('rarity', rarity);
          } else {
            next.delete('rarity');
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
    setCategory,
    setEdition,
    setRarity,
    setSearch,
  };
}
