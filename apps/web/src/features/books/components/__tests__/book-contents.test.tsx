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
  id: BOOK_ID,
  name: 'Curse of Strahd prep',
  slug: null,
  description: null,
  isPublic: false,
  isSystem: false,
  owner: { username: 'mara' },
  role: 'owner',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-06-27T00:00:00Z',
  monsterCount: 1,
  spellCount: 1,
  itemCount: 0,
};

const GOBLIN: BookMonster = {
  id: '22222222-2222-2222-2222-222222222222',
  slug: 'goblin',
  name: 'Goblin',
  edition: null,
  monsterType: 'humanoid',
  challengeRating: '1/4',
};

const ORC: BookMonster = {
  ...GOBLIN,
  id: '44444444-4444-4444-4444-444444444444',
  slug: 'orc',
  name: 'Orc',
  challengeRating: '1/2',
};

type ContentSummary = BookMonster | BookSpell | BookItem;

// typed so a fixture that drifts from the api's response shape fails tsc
function page(data: readonly ContentSummary[]) {
  return {
    data,
    metadata: {
      resultset: { count: data.length, offset: 0, limit: 20 },
      links: { prev: null, next: null },
    },
  };
}

function HashProbe() {
  const location = useLocation();
  return <div data-testid="hash">{location.hash}</div>;
}

// the book's monsters as the server holds them: removing one takes it out.
// each response is a copy, as over the wire
function serveMonsters(monsters: BookMonster[]) {
  mock
    .onGet(`/v1/books/${BOOK_ID}/monsters`)
    .reply(() => [200, page([...monsters])]);
  mock
    .onDelete(new RegExp(`/v1/books/${BOOK_ID}/monsters/.+`))
    .reply(({ url }) => {
      const index = monsters.findIndex(({ id }) => url?.endsWith(id) === true);
      if (index !== -1) {
        monsters.splice(index, 1);
      }
      return [204];
    });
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

beforeEach(() => {
  mock.onGet(`/v1/books/${BOOK_ID}/monsters`).reply(200, page([GOBLIN]));
  mock.onGet(`/v1/books/${BOOK_ID}/spells`).reply(
    200,
    page([
      {
        id: '33333333-3333-3333-3333-333333333333',
        slug: 'fireball',
        name: 'Fireball',
        edition: null,
        level: '3',
        school: 'evocation',
      },
    ]),
  );
  mock.onGet(`/v1/books/${BOOK_ID}/items`).reply(200, page([]));
});

afterEach(() => {
  mock.reset();
});

describe('BookContents', () => {
  it('renders a tab per content type with counts', () => {
    renderContents();
    expect(
      screen.getByRole('tab', { name: /monsters \(1\)/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: /spells \(1\)/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: /items \(0\)/i }),
    ).toBeInTheDocument();
  });

  it('defaults to the monsters tab and lists its content', async () => {
    renderContents();
    expect(
      await screen.findByRole('link', { name: 'Goblin' }),
    ).toBeInTheDocument();
  });

  it('switches tabs and reflects the active tab in the URL hash', async () => {
    const user = userEvent.setup();
    renderContents();
    await screen.findByRole('link', { name: 'Goblin' });

    await user.click(screen.getByRole('tab', { name: /spells/i }));

    expect(
      await screen.findByRole('link', { name: 'Fireball' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('hash')).toHaveTextContent('#spells');
  });

  it('keeps a tab search when switching away and back (hoisted state)', async () => {
    const user = userEvent.setup();
    renderContents();
    const search = await screen.findByPlaceholderText('Search monsters...');
    await user.type(search, 'gob');

    await user.click(screen.getByRole('tab', { name: /spells/i }));
    await screen.findByPlaceholderText('Search spells...');
    await user.click(screen.getByRole('tab', { name: /monsters/i }));

    expect(
      await screen.findByPlaceholderText('Search monsters...'),
    ).toHaveValue('gob');
  });

  it('has no accessibility violations', async () => {
    const { container } = renderContents();
    await screen.findByRole('link', { name: 'Goblin' });
    expect(await axe(container)).toHaveNoViolations();
  });

  it('offers to remove each entry from your own book', async () => {
    renderContents();
    expect(
      await screen.findByRole('button', {
        name: 'Remove Goblin from this book',
      }),
    ).toBeInTheDocument();
  });

  it('lists a book shared with you without remove buttons', async () => {
    renderContents({ ...BOOK, role: 'reader' });
    expect(
      await screen.findByRole('link', { name: 'Goblin' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /remove/i }),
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
      expect(screen.getByRole('tab', { name: /^monsters/i })).toHaveFocus();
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
      200,
      page([
        {
          id: 'a1a1a1a1-0000-4000-8000-000000002014',
          slug: 'aboleth',
          name: 'Aboleth',
          edition: '2014',
          monsterType: 'aberration',
          challengeRating: '10',
        },
        {
          id: 'a1a1a1a1-0000-4000-8000-000000002024',
          slug: 'aboleth',
          name: 'Aboleth',
          edition: '2024',
          monsterType: 'aberration',
          challengeRating: '10',
        },
      ]),
    );
    mock.onGet(`/v1/books/${BOOK_ID}/spells`).reply(200, page([]));
    mock.onGet(`/v1/books/${BOOK_ID}/items`).reply(200, page([]));
    // both entries share a slug, so react logs a duplicate key unless the
    // rows are keyed by id
    const consoleError = vi.spyOn(console, 'error');

    renderContents();

    const links = await screen.findAllByRole('link', { name: 'Aboleth' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `/monsters/aboleth?fromBook=${BOOK_ID}`,
      `/monsters/aboleth?fromBook=${BOOK_ID}&edition=2024`,
    ]);
    expect(screen.getByText('2014')).toBeInTheDocument();
    expect(screen.getByText('2024')).toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
