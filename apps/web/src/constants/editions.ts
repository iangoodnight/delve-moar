// SRD editions the API serves (see ADR 0016). Shared across features
// (monsters, spells, items, books) and the account settings.
import type { components } from '@delvemoar/api-types';

export type Edition = NonNullable<
  components['schemas']['MonsterSummary']['edition']
>;

export interface EditionOption {
  readonly badgeColor: 'gray' | 'iris';
  readonly description: string;
  readonly label: string;
  readonly value: Edition;
}

export const EDITIONS: readonly EditionOption[] = [
  {
    badgeColor: 'gray',
    description: '2014 rules (SRD 5.1)',
    label: '2014',
    value: '2014',
  },
  {
    badgeColor: 'iris',
    description: '2024 rules (SRD 5.2)',
    label: '2024',
    value: '2024',
  },
];

// what the API serves when a request names no edition
export const DEFAULT_EDITION: Edition = '2014';

export function getEditionOption(
  edition: Edition | null | undefined,
): EditionOption | undefined {
  return EDITIONS.find((option) => option.value === edition);
}

export function parseEdition(value: unknown): Edition | undefined {
  return EDITIONS.find((option) => option.value === value)?.value;
}

// detail urls without an edition resolve to the API default, so links to
// default-edition entries stay bare (and old bookmarks keep working)
export function withDetailEdition(
  href: string,
  edition: Edition | null | undefined,
): string {
  return edition && edition !== DEFAULT_EDITION
    ? appendEdition(href, edition)
    : href;
}

// list urls without an edition resolve to the viewer's preference, so a link
// back to a list always names the edition it came from
export function withListEdition(href: string, edition: Edition): string {
  return appendEdition(href, edition);
}

function appendEdition(href: string, edition: Edition): string {
  return `${href}${href.includes('?') ? '&' : '?'}edition=${edition}`;
}
