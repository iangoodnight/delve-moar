import { HttpStatus } from '@goodnight-dev/http';
import { Theme } from '@radix-ui/themes';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient } from '@/lib/api-client';
import { AuthProvider } from '@/lib/auth';

import { ItemGrid } from '../item-grid';

const MUNDANE_ITEM = {
  itemCategory: 'weapon',
  name: 'Longsword',
  rarity: null,
  slug: 'longsword',
};

const MAGIC_ITEM = {
  itemCategory: 'wondrous-items',
  name: 'Amulet of Health',
  rarity: 'rare',
  slug: 'amulet-of-health',
};

const EMPTY_RESPONSE = {
  data: [],
  metadata: {
    links: { next: null, prev: null },
    resultset: { count: 0, limit: 20, offset: 0 },
  },
};

const SINGLE_PAGE_RESPONSE = {
  data: [MUNDANE_ITEM, MAGIC_ITEM],
  metadata: {
    links: { next: null, prev: null },
    resultset: { count: 2, limit: 20, offset: 0 },
  },
};

const mock = new MockAdapter(apiClient);

afterEach(() => {
  mock.reset();
});

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <Theme>
            <MemoryRouter>{children}</MemoryRouter>
          </Theme>
        </AuthProvider>
      </QueryClientProvider>
    );
  }
  return Wrapper;
}

function renderGrid() {
  const Wrapper = makeWrapper();
  return render(
    <Wrapper>
      <ItemGrid />
    </Wrapper>,
  );
}

describe('ItemGrid', () => {
  it('renders the loading grid (aria-busy) on first page load', () => {
    mock
      .onGet('/v1/items')
      .reply(async () => await new Promise(() => undefined));

    const { container } = renderGrid();

    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  it('renders item cards when data resolves', async () => {
    mock.onGet('/v1/items').reply(HttpStatus.OK, SINGLE_PAGE_RESPONSE);

    renderGrid();

    await expect(screen.findByText('Longsword')).resolves.toBeInTheDocument();
    expect(screen.getByText('Amulet of Health')).toBeInTheDocument();
  });

  it('omits the rarity badge for mundane items but shows it for magic items', async () => {
    mock.onGet('/v1/items').reply(HttpStatus.OK, SINGLE_PAGE_RESPONSE);

    renderGrid();

    await expect(screen.findByText('Longsword')).resolves.toBeInTheDocument();
    expect(screen.getByText('Rare')).toBeInTheDocument();
    // Only one rarity badge: the magic item's. The mundane longsword has none.
    expect(screen.queryAllByText(/^Rare$/u)).toHaveLength(1);
  });

  it('renders an empty state when the results array is empty', async () => {
    mock.onGet('/v1/items').reply(HttpStatus.OK, EMPTY_RESPONSE);

    renderGrid();

    await expect(
      screen.findByText(/no items found/iu),
    ).resolves.toBeInTheDocument();
  });

  it('renders an error state when the API call fails', async () => {
    mock.onGet('/v1/items').reply(HttpStatus.INTERNAL_SERVER_ERROR, {
      developerMessage: 'Database is down',
      errorCode: 'internal_error',
      moreInfo: '',
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      userMessage: 'Something went wrong on our end.',
    });

    renderGrid();

    await expect(
      screen.findByText(/could not load items/iu),
    ).resolves.toBeInTheDocument();
  });
});
