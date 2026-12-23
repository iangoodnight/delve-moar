import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';

import { EditionToggle } from '@/components/srd';
import { TextField } from '@/components/ui/field';
import { Column, Row } from '@/components/ui/layout';
import { SearchField } from '@/components/ui/search-field';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/typography';
import {
  FILTER_GROUP_BASIS,
  FILTER_ROW_WRAP,
  SEARCH_GROUP_BASIS,
} from '@/constants/filter-layout';
import { MONSTER_TYPES } from '@/features/monsters/constants';
import { useMonsterFilters } from '@/features/monsters/hooks';
import { useRememberEdition } from '@/hooks/use-preferred-edition';

import styles from './monster-filters.module.css';

const ALL_TYPES_VALUE = '__all__';
const CR_MIN_VALUE = 0;
const CR_MAX_VALUE = 30;
const SEARCH_DEBOUNCE_MS = 300;

export function MonsterFilters(): ReactElement {
  const { filters, setCrMax, setCrMin, setEdition, setSearch, setType } =
    useMonsterFilters();
  const rememberEdition = useRememberEdition();
  const urlSearch = filters.search ?? '';
  const [searchInput, setSearchInput] = useState<string>(urlSearch);
  // Mirrors the URL search value we've already adopted into searchInput.
  // When the URL diverges (back button, deep link), the during-render
  // equality check below detects it and re-syncs.  This is React's
  // "store information from previous renders" pattern — preferred over
  // setState-inside-useEffect, which the React Compiler flags as a cascade.
  const [previousUrlSearch, setPreviousUrlSearch] = useState<string>(urlSearch);

  if (urlSearch !== previousUrlSearch) {
    setPreviousUrlSearch(urlSearch);
    setSearchInput(urlSearch);
  }

  // Debounce input -> URL.  The early return makes this a no-op when the
  // input already matches the URL, which covers the case where an external
  // URL change has just been adopted into searchInput by the during-render
  // sync above.
  useEffect(() => {
    if (searchInput === urlSearch) return;
    const timer = setTimeout(() => {
      setSearch(searchInput);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [urlSearch, searchInput, setSearch]);

  return (
    <Row align="end" gap="3" pb="1" wrap={FILTER_ROW_WRAP}>
      <Row align="end" flexBasis={SEARCH_GROUP_BASIS} gap="3">
        <Column flexGrow="1">
          <SearchField
            aria-label="Search monsters"
            focusOnSlash
            onChange={setSearchInput}
            onSubmit={() => {
              document.querySelector<HTMLElement>('[data-monster]')?.focus();
            }}
            placeholder="Search monsters..."
            value={searchInput}
          />
        </Column>
        <EditionToggle
          label="Edition"
          onChange={(edition) => {
            setEdition(edition);
            rememberEdition(edition);
          }}
          value={filters.edition}
        />
      </Row>
      <Column flexBasis={FILTER_GROUP_BASIS}>
        <Row
          gap={{ initial: '1', xs: '3' }}
          wrap={{ initial: 'wrap', xs: 'nowrap' }}
        >
          <Column
            flexGrow="1"
            gap="1"
            minWidth={{ initial: '100%', xs: '18rem' }}
          >
            <Label htmlFor="monster-type">Type</Label>
            <Select.Root
              onValueChange={(value) => {
                setType(value === ALL_TYPES_VALUE ? '' : value);
              }}
              value={filters.type ?? ALL_TYPES_VALUE}
            >
              <Select.Trigger
                className={styles['type-trigger']}
                id="monster-type"
                placeholder="Any type"
              />
              <Select.Content>
                <Select.Item value={ALL_TYPES_VALUE}>Any type</Select.Item>
                {MONSTER_TYPES.map((type) => {
                  return (
                    <Select.Item
                      key={type}
                      className={styles['type-option']}
                      value={type}
                    >
                      {type}
                    </Select.Item>
                  );
                })}
              </Select.Content>
            </Select.Root>
          </Column>
          <Column
            flexBasis="10rem"
            flexGrow={{ initial: '1', xs: '0' }}
            gap="1"
          >
            <Label htmlFor="monster-cr-min">CR min</Label>
            <TextField.Root
              id="monster-cr-min"
              max={CR_MAX_VALUE}
              min={CR_MIN_VALUE}
              onChange={(event) => {
                setCrMin(parseCrInput(event.currentTarget.value));
              }}
              placeholder={String(CR_MIN_VALUE)}
              type="number"
              value={filters.crMin ?? ''}
            />
          </Column>
          <Column
            flexBasis="10rem"
            flexGrow={{ initial: '1', xs: '0' }}
            gap="1"
          >
            <Label htmlFor="monster-cr-max">CR max</Label>
            <TextField.Root
              id="monster-cr-max"
              max={CR_MAX_VALUE}
              min={CR_MIN_VALUE}
              onChange={(event) => {
                setCrMax(parseCrInput(event.currentTarget.value));
              }}
              placeholder={String(CR_MAX_VALUE)}
              type="number"
              value={filters.crMax ?? ''}
            />
          </Column>
        </Row>
      </Column>
    </Row>
  );
}

function parseCrInput(raw: string): number | undefined {
  if (raw === '') return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}
