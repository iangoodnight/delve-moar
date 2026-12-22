import { HttpStatus } from '@goodnight-dev/http';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient } from '@/lib/api-client';
import { renderWithProvider } from '@/testing/setup';

import type { BookSummary } from '../../api/get-books';
import { AddToBookControl } from '../add-to-book-control';

const mock = new MockAdapter(apiClient);
const CONTENT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const USER = {
  createdAt: '2026-01-01T00:00:00Z',
  email: 'mara@example.com',
  emailVerified: true,
  id: '99999999-9999-9999-9999-999999999999',
  preferences: { preferredEdition: null },
  username: 'mara',
};

const BOOK: BookSummary = {
  createdAt: '2026-01-01T00:00:00Z',
  description: null,
  id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  isPublic: false,
  isSystem: false,
  name: 'Curse of Strahd prep',
  owner: { username: 'mara' },
  role: 'owner',
  slug: null,
  updatedAt: '2026-06-27T00:00:00Z',
};

function booksList(books: BookSummary[]) {
  return {
    data: books,
    metadata: {
      links: { next: null, prev: null },
      resultset: { count: books.length, limit: 100, offset: 0 },
    },
  };
}

function renderControl() {
  return renderWithProvider(
    <MemoryRouter initialEntries={['/monsters/goblin']}>
      <AddToBookControl
        contentId={CONTENT_ID}
        contentType="monster"
        memberships={[]}
      />
    </MemoryRouter>,
  );
}

function signIn() {
  document.cookie = 'dm_csrf=token';
  mock.onGet('/v1/auth/me').reply(HttpStatus.OK, USER);
}

afterEach(() => {
  mock.reset();
  document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

describe('AddToBookControl', () => {
  it('prompts anonymous visitors to log in', async () => {
    const user = userEvent.setup();
    renderControl();

    await user.click(screen.getByRole('button', { name: /add to book/iu }));
    await expect(
      screen.findByRole('link', { name: /log in/iu }),
    ).resolves.toHaveAttribute('href', '/login');
  });

  it("lists the signed-in user's books and adds on toggle", async () => {
    const user = userEvent.setup();
    signIn();
    mock.onGet('/v1/books').reply(HttpStatus.OK, booksList([BOOK]));
    mock
      .onPut(`/v1/books/${BOOK.id}/monsters/${CONTENT_ID}`)
      .reply(HttpStatus.NO_CONTENT);
    renderControl();

    // Wait for auth to resolve: while loading, the anon prompt renders a
    // same-labeled button, so gate on the menu trigger before clicking.
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /add to book/iu }),
      ).toHaveAttribute('aria-haspopup', 'menu');
    });
    await user.click(screen.getByRole('button', { name: /add to book/iu }));
    await user.click(
      await screen.findByRole('menuitemcheckbox', {
        name: 'Curse of Strahd prep',
      }),
    );

    await waitFor(() => {
      expect(mock.history.put).toHaveLength(1);
    });
  });
});
