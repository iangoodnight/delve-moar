import { HttpStatus } from '@goodnight-dev/http';
import { Theme } from '@radix-ui/themes';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import { apiClient } from '@/lib/api-client';

import type { Book } from '../../api/get-book';
import type {
  BookItem,
  BookMonster,
  BookSpell,
} from '../../api/get-book-contents';
import { BookContents } from '../book-contents';

const mock = new MockAdapter(apiClient);
const BOOK_ID = '11111111-1111-1111-1111-111111111111';

const BOOK: Book = {
  createdAt: '2026-01-01T00:00:00Z',
  description: null,
  id: BOOK_ID,
  isPublic: false,
  isSystem: false,
  itemCount: 0,
  monsterCount: 1,
  name: 'Curse of Strahd prep',
  owner: { username: 'mara' },
  role: 'owner',
  slug: null,
  spellCount: 1,
  updatedAt: '2026-06-27T00:00:00Z',
};

const GOBLIN: BookMonster = {
  challengeRating: '1/4',
  edition: null,
  id: '22222222-2222-2222-2222-222222222222',
  monsterType: 'humanoid',
  name: 'Goblin',
  slug: 'goblin',
};

const ORC: BookMonster = {
  ...GOBLIN,
  challengeRating: '1/2',
  id: '44444444-4444-4444-4444-444444444444',
  name: 'Orc',
  slug: 'orc',
};

type ContentSummary = BookItem | BookMonster | BookSpell;

function HashProbe() {
  const location = useLocation();
  return <div data-testid="hash">{location.hash}</div>;
}

// typed so a fixture that drifts from the API's response shape fails tsc
function page(data: readonly ContentSummary[]) {
  return {
    data,
    metadata: {
      links: { next: null, prev: null },
      resultset: { count: data.length, limit: 20, offset: 0 },
    },
  };
}

function renderContents(book: Book = BOOK) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <HelmetProvider>
        <Theme>
          <MemoryRouter initialEntries={[`/account/books/${BOOK_ID}`]}>
            <BookContents book={book} />
            <HashProbe />
          </MemoryRouter>
        </Theme>
      </HelmetProvider>
    </QueryClientProvider>,
  );
}

// the book's monsters as the server holds them: removing one takes it out.
// each response is a copy, as over the wire
function serveMonsters(monsters: BookMonster[]) {
  mock
    .onGet(`/v1/books/${BOOK_ID}/monsters`)
    .reply(() => [HttpStatus.OK, page([...monsters])]);
  mock
    .onDelete(new RegExp(`/v1/books/${BOOK_ID}/monsters/.+`, 'u'))
    .reply(({ url }) => {
      const index = monsters.findIndex(({ id }) => url?.endsWith(id) === true);
      if (index !== -1) {
        monsters.splice(index, 1);
      }
      return [HttpStatus.NO_CONTENT];
    });
}

beforeEach(() => {
  mock
    .onGet(`/v1/books/${BOOK_ID}/monsters`)
    .reply(HttpStatus.OK, page([GOBLIN]));
  mock.onGet(`/v1/books/${BOOK_ID}/spells`).reply(
    HttpStatus.OK,
    page([
      {
        edition: null,
        id: '33333333-3333-3333-3333-333333333333',
        level: '3',
        name: 'Fireball',
        school: 'evocation',
        slug: 'fireball',
      },
    ]),
  );
  mock.onGet(`/v1/books/${BOOK_ID}/items`).reply(HttpStatus.OK, page([]));
});

afterEach(() => {
  mock.reset();
});

describe('BookContents', () => {
  it('renders a tab per content type with counts', () => {
    renderContents();
    expect(
      screen.getByRole('tab', { name: /monsters \(1\)/iu }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: /spells \(1\)/iu }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: /items \(0\)/iu }),
    ).toBeInTheDocument();
  });

  it('defaults to the monsters tab and lists its content', async () => {
    renderContents();
    await expect(
      screen.findByRole('link', { name: 'Goblin' }),
    ).resolves.toBeInTheDocument();
  });

  it('switches tabs and reflects the active tab in the URL hash', async () => {
    const user = userEvent.setup();
    renderContents();
    await screen.findByRole('link', { name: 'Goblin' });

    await user.click(screen.getByRole('tab', { name: /spells/iu }));

    await expect(
      screen.findByRole('link', { name: 'Fireball' }),
    ).resolves.toBeInTheDocument();
    expect(screen.getByTestId('hash')).toHaveTextContent('#spells');
  });

  it('keeps a tab search when switching away and back (hoisted state)', async () => {
    const user = userEvent.setup();
    renderContents();
    const search = await screen.findByPlaceholderText('Search monsters...');
    await user.type(search, 'gob');

    await user.click(screen.getByRole('tab', { name: /spells/iu }));
    await screen.findByPlaceholderText('Search spells...');
    await user.click(screen.getByRole('tab', { name: /monsters/iu }));

    await expect(
      screen.findByPlaceholderText('Search monsters...'),
    ).resolves.toHaveValue('gob');
  });

  it('has no accessibility violations', async () => {
    const { container } = renderContents();
    await screen.findByRole('link', { name: 'Goblin' });
    await expect(axe(container)).resolves.toHaveNoViolations();
  });

  it('offers to remove each entry from your own book', async () => {
    renderContents();
    await expect(
      screen.findByRole('button', {
        name: 'Remove Goblin from this book',
      }),
    ).resolves.toBeInTheDocument();
  });

  it('lists a book shared with you without remove buttons', async () => {
    renderContents({ ...BOOK, role: 'reader' });
    await expect(
      screen.findByRole('link', { name: 'Goblin' }),
    ).resolves.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /remove/iu }),
    ).not.toBeInTheDocument();
  });
});

describe('BookContents — after a removal', () => {
  it("moves focus to the next entry's remove button", async () => {
    const user = userEvent.setup();
    serveMonsters([GOBLIN, ORC]);
    renderContents();

    await user.click(
      await screen.findByRole('button', {
        name: 'Remove Goblin from this book',
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Remove' }));

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Remove Orc from this book' }),
      ).toHaveFocus();
    });
  });

  it('moves focus to the tab once its last entry is removed', async () => {
    const user = userEvent.setup();
    serveMonsters([GOBLIN]);
    renderContents();

    await user.click(
      await screen.findByRole('button', {
        name: 'Remove Goblin from this book',
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Remove' }));

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /^monsters/iu })).toHaveFocus();
    });
    expect(
      screen.getByText('No monsters in this book yet.'),
    ).toBeInTheDocument();
  });
});

describe('BookContents — editions', () => {
  it('badges, links, and keys each entry of a book that mixes editions', async () => {
    mock.resetHandlers();
    mock.onGet(`/v1/books/${BOOK_ID}/monsters`).reply(
      HttpStatus.OK,
      page([
        {
          challengeRating: '10',
          edition: '2014',
          id: 'a1a1a1a1-0000-4000-8000-000000002014',
          monsterType: 'aberration',
          name: 'Aboleth',
          slug: 'aboleth',
        },
        {
          challengeRating: '10',
          edition: '2024',
          id: 'a1a1a1a1-0000-4000-8000-000000002024',
          monsterType: 'aberration',
          name: 'Aboleth',
          slug: 'aboleth',
        },
      ]),
    );
    mock.onGet(`/v1/books/${BOOK_ID}/spells`).reply(HttpStatus.OK, page([]));
    mock.onGet(`/v1/books/${BOOK_ID}/items`).reply(HttpStatus.OK, page([]));
    // both entries share a slug, so react logs a duplicate key unless the
    // rows are keyed by id
    const consoleError = vi.spyOn(console, 'error');

    renderContents();

    const links = await screen.findAllByRole('link', { name: 'Aboleth' });
    expect(links.map((link) => link.getAttribute('href'))).toStrictEqual([
      `/monsters/aboleth?fromBook=${BOOK_ID}`,
      `/monsters/aboleth?fromBook=${BOOK_ID}&edition=2024`,
    ]);
    expect(screen.getByText('2014')).toBeInTheDocument();
    expect(screen.getByText('2024')).toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
