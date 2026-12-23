import type { ReactElement } from 'react';
import { useEffect, useState } from 'react';

import { EditionToggle } from '@/components/srd';
import { Column, Row } from '@/components/ui/layout';
import { SearchField } from '@/components/ui/search-field';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/typography';
import {
  FILTER_GROUP_BASIS,
  FILTER_ROW_WRAP,
  SEARCH_GROUP_BASIS,
} from '@/constants/filter-layout';
import { isRarityCapable, ITEM_CATEGORIES } from '@/constants/item-categories';
import { ITEM_RARITIES } from '@/constants/item-rarities';
import { useItemFilters } from '@/features/items/hooks';
import { useRememberEdition } from '@/hooks/use-preferred-edition';

import styles from './item-filters.module.css';

const ALL_VALUE = '__all__';
const SEARCH_DEBOUNCE_MS = 300;

export function ItemFilters(): ReactElement {
  const { filters, setCategory, setEdition, setRarity, setSearch } =
    useItemFilters();
  const rememberEdition = useRememberEdition();
  const urlSearch = filters.search ?? '';
  const [searchInput, setSearchInput] = useState<string>(urlSearch);
  const [previousUrlSearch, setPreviousUrlSearch] = useState<string>(urlSearch);

  if (urlSearch !== previousUrlSearch) {
    setPreviousUrlSearch(urlSearch);
    setSearchInput(urlSearch);
  }

  useEffect(() => {
    if (searchInput === urlSearch) return;
    const timer = setTimeout(() => {
      setSearch(searchInput);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [urlSearch, searchInput, setSearch]);

  const isRarityEnabled = isRarityCapable(filters.category);

  return (
    <Row align="end" gap="3" pb="1" wrap={FILTER_ROW_WRAP}>
      <Row align="end" flexBasis={SEARCH_GROUP_BASIS} gap="3">
        <Column flexGrow="1">
          <SearchField
            aria-label="Search items"
            focusOnSlash
            onChange={setSearchInput}
            onSubmit={() => {
              document.querySelector<HTMLElement>('[data-item]')?.focus();
            }}
            placeholder="Search items..."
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
            <Label htmlFor="item-category">Category</Label>
            <Select.Root
              onValueChange={(value) => {
                setCategory(value === ALL_VALUE ? '' : value);
              }}
              value={filters.category ?? ALL_VALUE}
            >
              <Select.Trigger
                className={styles['category-trigger']}
                id="item-category"
                placeholder="Any category"
              />
              <Select.Content>
                <Select.Item value={ALL_VALUE}>Any category</Select.Item>
                {ITEM_CATEGORIES.map((category) => (
                  <Select.Item key={category.value} value={category.value}>
                    {category.label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Column>
          <Column
            flexBasis="14rem"
            flexGrow={{ initial: '1', xs: '0' }}
            gap="1"
          >
            <Label htmlFor="item-rarity">Rarity</Label>
            <Select.Root
              disabled={!isRarityEnabled}
              onValueChange={(value) => {
                setRarity(value === ALL_VALUE ? '' : value);
              }}
              value={filters.rarity ?? ALL_VALUE}
            >
              <Select.Trigger id="item-rarity" placeholder="Any rarity" />
              <Select.Content>
                <Select.Item value={ALL_VALUE}>Any rarity</Select.Item>
                {ITEM_RARITIES.map((rarity) => (
                  <Select.Item key={rarity.value} value={rarity.value}>
                    {rarity.label}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Column>
        </Row>
      </Column>
    </Row>
  );
}
