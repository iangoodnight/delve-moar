import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { createRef } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import { MONSTER_SORT_OPTIONS } from '../../constants';
import { BookContentSection } from '../book-content-section';

type Props = ComponentProps<typeof BookContentSection>;

const ROWS = [
  {
    badges: [{ label: 'Humanoid' }, { label: 'CR 1/4' }],
    href: '/monsters/goblin',
    id: '11111111-1111-1111-1111-111111111111',
    key: 'goblin',
    name: 'Goblin',
  },
];

function makeProps({ canRemove = true }: { canRemove?: boolean } = {}) {
  const onSearchChange = vi.fn<(value: string) => void>();
  const onColumnChange = vi.fn<(value: string) => void>();
  const onDirectionToggle = vi.fn<() => void>();
  const onLoadMore = vi.fn<() => void>();
  const onRemoveRow = vi.fn<(id: string) => void>();
  const props: Props = {
    emptyLabel: 'No monsters in this book yet.',
    title: 'Monsters',
    ...(canRemove && { onRemoveRow }),
    fallbackRef: createRef(),
    list: {
      errorMessage: undefined,
      hasNextPage: false,
      isError: false,
      isFetchingNextPage: false,
      isLoading: false,
      onLoadMore,
      rows: ROWS,
    },
    search: {
      hasActiveQuery: false,
      onChange: onSearchChange,
      placeholder: 'Search monsters...',
      value: '',
    },
    sort: {
      column: 'name',
      direction: 'asc',
      onColumnChange,
      onDirectionToggle,
      options: MONSTER_SORT_OPTIONS,
    },
  };
  return {
    onColumnChange,
    onDirectionToggle,
    onRemoveRow,
    onSearchChange,
    props,
  };
}

function renderSection(props: Props) {
  return render(
    <Theme>
      <MemoryRouter>
        <BookContentSection {...props} />
      </MemoryRouter>
    </Theme>,
  );
}

describe('BookContentSection', () => {
  it('offers no remove buttons without a remove handler', () => {
    const { props } = makeProps({ canRemove: false });
    renderSection(props);
    expect(screen.getByRole('link', { name: 'Goblin' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /remove/iu }),
    ).not.toBeInTheDocument();
  });

  it('renders the content rows', () => {
    const { props } = makeProps();
    renderSection(props);
    expect(screen.getByRole('link', { name: 'Goblin' })).toBeInTheDocument();
  });

  it('confirms before removing a row from the book', async () => {
    const user = userEvent.setup();
    const { onRemoveRow, props } = makeProps();
    renderSection(props);

    await user.click(
      screen.getByRole('button', { name: /remove goblin from this book/iu }),
    );
    // The row control opens a confirmation rather than removing immediately.
    expect(onRemoveRow).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(onRemoveRow).toHaveBeenCalledWith(ROWS[0]?.id);
  });

  it('does not remove when the confirmation is cancelled', async () => {
    const user = userEvent.setup();
    const { onRemoveRow, props } = makeProps();
    renderSection(props);

    await user.click(
      screen.getByRole('button', { name: /remove goblin from this book/iu }),
    );
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(onRemoveRow).not.toHaveBeenCalled();
  });

  it('reports search input changes', async () => {
    const user = userEvent.setup();
    const { onSearchChange, props } = makeProps();
    renderSection(props);

    await user.type(screen.getByPlaceholderText('Search monsters...'), 'g');
    expect(onSearchChange).toHaveBeenCalledWith('g');
  });

  it('clears the search on Escape', async () => {
    const user = userEvent.setup();
    const { onSearchChange, props } = makeProps();
    renderSection({ ...props, search: { ...props.search, value: 'goblin' } });

    await user.click(screen.getByPlaceholderText('Search monsters...'));
    await user.keyboard('{Escape}');
    expect(onSearchChange).toHaveBeenCalledWith('');
  });

  it('toggles the sort direction', async () => {
    const user = userEvent.setup();
    const { onDirectionToggle, props } = makeProps();
    renderSection(props);

    await user.click(screen.getByRole('button', { name: /sort direction/iu }));
    expect(onDirectionToggle).toHaveBeenCalledTimes(1);
  });

  it('reflects the descending direction in the control label', () => {
    const { props } = makeProps();
    renderSection({ ...props, sort: { ...props.sort, direction: 'desc' } });
    expect(
      screen.getByRole('button', { name: /descending/iu }),
    ).toBeInTheDocument();
  });

  it('shows the empty label when the book has none of this type', () => {
    const { props } = makeProps();
    renderSection({ ...props, list: { ...props.list, rows: [] } });
    expect(
      screen.getByText('No monsters in this book yet.'),
    ).toBeInTheDocument();
  });

  it('shows a no-results message when a search matches nothing', () => {
    const { props } = makeProps();
    renderSection({
      ...props,
      list: { ...props.list, rows: [] },
      search: { ...props.search, hasActiveQuery: true },
    });
    expect(
      screen.getByText(/no monsters match your search/iu),
    ).toBeInTheDocument();
  });

  it('surfaces an error state', () => {
    const { props } = makeProps();
    renderSection({
      ...props,
      list: {
        ...props.list,
        errorMessage: 'Boom.',
        isError: true,
        rows: [],
      },
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      /could not load monsters/iu,
    );
  });

  it('has no accessibility violations', async () => {
    const { props } = makeProps();
    const { container } = renderSection(props);
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
