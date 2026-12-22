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

import { MonsterGrid } from '../monster-grid';

const SAMPLE_MONSTER = {
  challengeRating: '17',
  monsterType: 'dragon',
  name: 'Adult Red Dragon',
  slug: 'adult-red-dragon',
};

const EMPTY_RESPONSE = {
  data: [],
  metadata: {
    links: { next: null, prev: null },
    resultset: { count: 0, limit: 20, offset: 0 },
  },
};

const SINGLE_PAGE_RESPONSE = {
  data: [SAMPLE_MONSTER],
  metadata: {
    links: { next: null, prev: null },
    resultset: { count: 1, limit: 20, offset: 0 },
  },
};

const mock = new MockAdapter(apiClient);

afterEach(() => {
  mock.reset();
});

function makeWrapper() {
  // Fresh QueryClient per render so cache state from one test never leaks
  // into another.  retry: false so error states surface on the first failure.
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
      <MonsterGrid />
    </Wrapper>,
  );
}

describe('MonsterGrid', () => {
  it('renders the loading grid (aria-busy) on first page load', () => {
    // Resolve never — keeps the query in pending state long enough to assert
    // the skeleton grid is visible.
    mock
      .onGet('/v1/monsters')
      .reply(async () => await new Promise(() => undefined));

    const { container } = renderGrid();

    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  it('renders monster cards when data resolves', async () => {
    mock.onGet('/v1/monsters').reply(HttpStatus.OK, SINGLE_PAGE_RESPONSE);

    renderGrid();

    await expect(
      screen.findByText('Adult Red Dragon'),
    ).resolves.toBeInTheDocument();
  });

  it('renders an empty state when the results array is empty', async () => {
    mock.onGet('/v1/monsters').reply(HttpStatus.OK, EMPTY_RESPONSE);

    renderGrid();

    await expect(
      screen.findByText(/no monsters found/iu),
    ).resolves.toBeInTheDocument();
  });

  it('renders an error state when the API call fails', async () => {
    mock.onGet('/v1/monsters').reply(HttpStatus.INTERNAL_SERVER_ERROR, {
      developerMessage: 'Database is down',
      errorCode: 'internal_error',
      moreInfo: '',
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      userMessage: 'Something went wrong on our end.',
    });

    renderGrid();

    await expect(
      screen.findByText(/could not load monsters/iu),
    ).resolves.toBeInTheDocument();
  });
});
