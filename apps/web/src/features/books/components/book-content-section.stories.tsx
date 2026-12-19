import type { Meta, StoryObj } from '@storybook/react-vite';
import { createRef } from 'react';

import { Box } from '@/components/ui/layout';

import { MONSTER_SORT_OPTIONS } from '../constants';

import { BookContentSection } from './book-content-section';

function noop() {
  /* no-op */
}

const ROWS = [
  {
    badges: [{ label: 'Humanoid' }, { label: 'CR 1/4' }],
    href: '/monsters/goblin',
    id: '11111111-1111-1111-1111-111111111111',
    key: 'goblin',
    name: 'Goblin',
  },
  {
    badges: [{ label: 'Humanoid' }, { label: 'CR 1/2' }],
    href: '/monsters/orc',
    id: '22222222-2222-2222-2222-222222222222',
    key: 'orc',
    name: 'Orc',
  },
  {
    badges: [{ label: 'Dragon' }, { label: 'CR 17' }],
    href: '/monsters/adult-red-dragon',
    id: '33333333-3333-3333-3333-333333333333',
    key: 'adult-red-dragon',
    name: 'Adult Red Dragon',
  },
];

const baseArgs = {
  emptyLabel: 'No monsters in this book yet.',
  fallbackRef: createRef<HTMLElement>(),
  list: {
    errorMessage: undefined,
    hasNextPage: false,
    isError: false,
    isFetchingNextPage: false,
    isLoading: false,
    onLoadMore: noop,
    rows: ROWS,
  },
  onRemoveRow: noop,
  search: {
    hasActiveQuery: false,
    onChange: noop,
    placeholder: 'Search monsters...',
    value: '',
  },
  sort: {
    column: 'name',
    direction: 'asc' as const,
    onColumnChange: noop,
    onDirectionToggle: noop,
    options: MONSTER_SORT_OPTIONS,
  },
  title: 'Monsters',
};

const meta: Meta<typeof BookContentSection> = {
  args: baseArgs,
  component: BookContentSection,
  decorators: [
    (Story) => (
      <Box style={{ maxWidth: 640, width: '100%' }}>
        <Story />
      </Box>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          'One content type inside a book: a search box, a sort column ' +
          'select plus a direction toggle, and the list of rows. The parent ' +
          'owns the filter state; this component is presentational. Without ' +
          'an onRemoveRow handler, as on a book shared with you, the rows ' +
          'have no remove buttons.',
      },
    },
  },
  title: 'Features/Books/BookContentSection',
};

export default meta;

type Story = StoryObj<typeof BookContentSection>;

export const Default: Story = {};

// a book shared with you: the same list, without the remove buttons
export const ReadOnly: Story = {
  render: ({ emptyLabel, fallbackRef, list, search, sort, title }) => (
    <BookContentSection
      emptyLabel={emptyLabel}
      fallbackRef={fallbackRef}
      list={list}
      search={search}
      sort={sort}
      title={title}
    />
  ),
};

export const Empty: Story = {
  args: { list: { ...baseArgs.list, rows: [] } },
};

export const NoResults: Story = {
  args: {
    list: { ...baseArgs.list, rows: [] },
    search: { ...baseArgs.search, hasActiveQuery: true, value: 'zzz' },
  },
};

export const ErrorState: Story = {
  args: {
    list: { ...baseArgs.list, errorMessage: 'Boom.', isError: true, rows: [] },
  },
};

export const Loading: Story = {
  args: { list: { ...baseArgs.list, isLoading: true, rows: [] } },
};
