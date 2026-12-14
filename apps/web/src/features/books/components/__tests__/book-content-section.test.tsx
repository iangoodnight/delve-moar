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
    key: 'goblin',
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Goblin',
    href: '/monsters/goblin',
    badges: [{ label: 'Humanoid' }, { label: 'CR 1/4' }],
  },
];

function makeProps({ canRemove = true }: { canRemove?: boolean } = {}) {
  const onSearchChange = vi.fn();
  const onColumnChange = vi.fn();
  const onDirectionToggle = vi.fn();
  const onLoadMore = vi.fn();
  const onRemoveRow = vi.fn();
  const props: Props = {
    title: 'Monsters',
    emptyLabel: 'No monsters in this book yet.',
    ...(canRemove && { onRemoveRow }),
    search: {
      value: '',
      placeholder: 'Search monsters...',
      hasActiveQuery: false,
      onChange: onSearchChange,
    },
    sort: {
      column: 'name',
      direction: 'asc',
      options: MONSTER_SORT_OPTIONS,
      onColumnChange,
      onDirectionToggle,
    },
    list: {
      rows: ROWS,
      isLoading: false,
      isError: false,
      errorMessage: undefined,
      hasNextPage: false,
      isFetchingNextPage: false,
      onLoadMore,
    },
    fallbackRef: createRef(),
  };
  return {
    props,
    onSearchChange,
    onColumnChange,
    onDirectionToggle,
    onRemoveRow,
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
      screen.queryByRole('button', { name: /remove/i }),
    ).not.toBeInTheDocument();
  });

  it('renders the content rows', () => {
    const { props } = makeProps();
    renderSection(props);
    expect(screen.getByRole('link', { name: 'Goblin' })).toBeInTheDocument();
  });

  it('confirms before removing a row from the book', async () => {
    const user = userEvent.setup();
    const { props, onRemoveRow } = makeProps();
    renderSection(props);

    await user.click(
      screen.getByRole('button', { name: /remove goblin from this book/i }),
    );
    // The row control opens a confirmation rather than removing immediately.
    expect(onRemoveRow).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(onRemoveRow).toHaveBeenCalledWith(ROWS[0]?.id);
  });

  it('does not remove when the confirmation is cancelled', async () => {
    const user = userEvent.setup();
    const { props, onRemoveRow } = makeProps();
    renderSection(props);

    await user.click(
      screen.getByRole('button', { name: /remove goblin from this book/i }),
    );
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(onRemoveRow).not.toHaveBeenCalled();
  });

  it('reports search input changes', async () => {
    const user = userEvent.setup();
    const { props, onSearchChange } = makeProps();
    renderSection(props);

    await user.type(screen.getByPlaceholderText('Search monsters...'), 'g');
    expect(onSearchChange).toHaveBeenCalledWith('g');
  });

  it('clears the search on Escape', async () => {
    const user = userEvent.setup();
    const { props, onSearchChange } = makeProps();
    renderSection({ ...props, search: { ...props.search, value: 'goblin' } });

    await user.click(screen.getByPlaceholderText('Search monsters...'));
    await user.keyboard('{Escape}');
    expect(onSearchChange).toHaveBeenCalledWith('');
  });

  it('toggles the sort direction', async () => {
    const user = userEvent.setup();
    const { props, onDirectionToggle } = makeProps();
    renderSection(props);

    await user.click(screen.getByRole('button', { name: /sort direction/i }));
    expect(onDirectionToggle).toHaveBeenCalledTimes(1);
  });

  it('reflects the descending direction in the control label', () => {
    const { props } = makeProps();
    renderSection({ ...props, sort: { ...props.sort, direction: 'desc' } });
    expect(
      screen.getByRole('button', { name: /descending/i }),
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
      search: { ...props.search, hasActiveQuery: true },
      list: { ...props.list, rows: [] },
    });
    expect(
      screen.getByText(/no monsters match your search/i),
    ).toBeInTheDocument();
  });

  it('surfaces an error state', () => {
    const { props } = makeProps();
    renderSection({
      ...props,
      list: {
        ...props.list,
        rows: [],
        isError: true,
        errorMessage: 'Boom.',
      },
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      /could not load monsters/i,
    );
  });

  it('has no accessibility violations', async () => {
    const { props } = makeProps();
    const { container } = renderSection(props);
    expect(await axe(container)).toHaveNoViolations();
  });
});
