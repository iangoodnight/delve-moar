import { HttpStatus } from '@goodnight-dev/http';
import { isRecord } from '@goodnight-dev/predicate';
import { Theme } from '@radix-ui/themes';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';

import type { BookListResponse, BookSummary } from '../../api/get-books';
import { MyBooks } from '../my-books';

const mock = new MockAdapter(apiClient);

const BOOK: BookSummary = {
  createdAt: '2026-01-01T00:00:00Z',
  description: 'Barovia.',
  id: '11111111-1111-1111-1111-111111111111',
  isPublic: false,
  isSystem: false,
  name: 'Curse of Strahd prep',
  owner: { username: 'mara' },
  role: 'owner',
  slug: null,
  updatedAt: '2026-06-27T00:00:00Z',
};

const SHARED_BOOK: BookSummary = {
  ...BOOK,
  description: 'Jungle hazards.',
  id: '22222222-2222-2222-2222-222222222222',
  name: 'Chult survival guide',
  owner: { username: 'theo' },
  role: 'reader',
};

const SECOND_BOOK: BookSummary = {
  ...BOOK,
  description: 'Chult.',
  id: '33333333-3333-3333-3333-333333333333',
  name: 'Tomb of Annihilation prep',
};

const SERVER_ERROR = {
  developerMessage: 'boom',
  errorCode: 'INTERNAL',
  moreInfo: '',
  status: HttpStatus.INTERNAL_SERVER_ERROR,
  userMessage: 'Boom.',
};

interface BookLists {
  readonly owned?: ListReply;
  readonly shared?: ListReply;
}

type ListReply = 'error' | readonly BookSummary[];

function listResponse(books: readonly BookSummary[]): BookListResponse {
  return {
    data: books,
    metadata: {
      links: { next: null, prev: null },
      resultset: { count: books.length, limit: 100, offset: 0 },
    },
  };
}

// My Books asks for two lists from one endpoint; answer each by its scope
function mockBooks({ owned = [], shared = [] }: BookLists) {
  mock.onGet('/v1/books').reply((config) => {
    const reply = scopeOf(config.params) === 'shared' ? shared : owned;
    return reply === 'error'
      ? [HttpStatus.INTERNAL_SERVER_ERROR, SERVER_ERROR]
      : [HttpStatus.OK, listResponse(reply)];
  });
}

function renderMyBooks() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <HelmetProvider>
        <Theme>
          <MemoryRouter>
            <MyBooks />
          </MemoryRouter>
        </Theme>
      </HelmetProvider>
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

function scopeOf(params: unknown): string | undefined {
  const scope = isRecord(params) ? params['scope'] : undefined;
  return typeof scope === 'string' ? scope : undefined;
}

// your own books as the server holds them: deleting one takes it out. each
// response is a copy, as over the wire
function serveOwnedBooks(books: BookSummary[]) {
  mock
    .onGet('/v1/books')
    .reply((config) => [
      HttpStatus.OK,
      listResponse(scopeOf(config.params) === 'shared' ? [] : [...books]),
    ]);
  mock.onDelete(/\/v1\/books\/.+/u).reply(({ url }) => {
    const index = books.findIndex(({ id }) => url?.endsWith(id) === true);
    if (index !== -1) {
      books.splice(index, 1);
    }
    return [HttpStatus.NO_CONTENT];
  });
}

afterEach(() => {
  mock.reset();
});

describe('MyBooks', () => {
  it('requests your own books and the ones shared with you', async () => {
    mockBooks({});
    const { queryClient } = renderMyBooks();

    await screen.findByText('No books yet');
    await waitFor(() => {
      expect(queryClient.isFetching()).toBe(0);
    });
    const scopes = mock.history.get.map((request) => scopeOf(request.params));
    expect(new Set(scopes)).toStrictEqual(new Set(['owned', 'shared']));
  });

  it('shows the empty state when there are no books', async () => {
    mockBooks({});
    renderMyBooks();

    await expect(
      screen.findByText('No books yet'),
    ).resolves.toBeInTheDocument();
  });

  it('renders a card for each owned book', async () => {
    mockBooks({ owned: [BOOK] });
    renderMyBooks();

    await expect(
      screen.findByRole('link', { name: 'Curse of Strahd prep' }),
    ).resolves.toBeInTheDocument();
  });

  it('shows an error state when the request fails', async () => {
    mockBooks({ owned: 'error' });
    renderMyBooks();

    await expect(
      screen.findByText(/could not load your books/iu),
    ).resolves.toBeInTheDocument();
  });

  it('lists books shared with you in a section of their own', async () => {
    mockBooks({ owned: [BOOK], shared: [SHARED_BOOK] });
    renderMyBooks();

    const section = await screen.findByRole('region', {
      name: 'Shared with you',
    });
    expect(
      within(section).getByRole('link', { name: 'Chult survival guide' }),
    ).toHaveAttribute('href', `/account/books/${SHARED_BOOK.id}`);
    expect(within(section).getByText('Shared by theo')).toBeInTheDocument();
    expect(
      within(section).queryByRole('button', { name: /^(?:delete|edit) /iu }),
    ).not.toBeInTheDocument();
    expect(
      within(section).queryByRole('link', { name: 'Curse of Strahd prep' }),
    ).not.toBeInTheDocument();
  });

  it('lists shared books when you own none yet', async () => {
    mockBooks({ shared: [SHARED_BOOK] });
    renderMyBooks();

    await expect(
      screen.findByRole('region', { name: 'Shared with you' }),
    ).resolves.toBeInTheDocument();
    await expect(
      screen.findByText('No books yet'),
    ).resolves.toBeInTheDocument();
  });

  it('leaves the shared section out when nothing is shared', async () => {
    mockBooks({ owned: [BOOK] });
    const { queryClient } = renderMyBooks();

    await screen.findByRole('link', { name: 'Curse of Strahd prep' });
    await waitFor(() => {
      expect(queryClient.isFetching()).toBe(0);
    });
    expect(
      screen.queryByRole('region', { name: 'Shared with you' }),
    ).not.toBeInTheDocument();
  });

  it('says so when the shared books fail to load', async () => {
    mockBooks({ owned: [BOOK], shared: 'error' });
    renderMyBooks();

    const section = await screen.findByRole('region', {
      name: 'Shared with you',
    });
    expect(within(section).getByRole('alert')).toHaveTextContent(
      /could not load the books shared with you/iu,
    );
  });

  it("moves focus to the next book's Delete button once one is deleted", async () => {
    const user = userEvent.setup();
    serveOwnedBooks([BOOK, SECOND_BOOK]);
    renderMyBooks();

    await user.click(
      await screen.findByRole('button', {
        name: 'Delete Curse of Strahd prep',
      }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Delete book' }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole('button', {
          name: 'Delete Tomb of Annihilation prep',
        }),
      ).toHaveFocus();
    });
  });

  it('moves focus to the My books heading once the last book is deleted', async () => {
    const user = userEvent.setup();
    serveOwnedBooks([BOOK]);
    renderMyBooks();

    await user.click(
      await screen.findByRole('button', {
        name: 'Delete Curse of Strahd prep',
      }),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Delete book' }),
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'My books' })).toHaveFocus();
    });
    expect(
      screen.queryByRole('link', { name: 'Curse of Strahd prep' }),
    ).not.toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    mockBooks({ owned: [BOOK], shared: [SHARED_BOOK] });
    const { container } = renderMyBooks();

    await screen.findByRole('link', { name: 'Curse of Strahd prep' });
    await screen.findByRole('region', { name: 'Shared with you' });
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
