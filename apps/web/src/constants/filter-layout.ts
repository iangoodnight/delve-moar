// one layout for every list's filter row, so the search box keeps its size
// moving between monsters, spells, and items. below md the row wraps into
// full-width lines; side by side, the two groups split the row evenly
export const FILTER_ROW_WRAP = {
  initial: 'wrap-reverse',
  md: 'nowrap',
} as const;

export const SEARCH_GROUP_BASIS = {
  initial: '100%',
  md: '50%',
} as const;

export const FILTER_GROUP_BASIS = {
  initial: '100%',
  md: 'calc(50% - var(--space-3))',
} as const;
