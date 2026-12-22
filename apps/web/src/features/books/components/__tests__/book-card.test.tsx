import { screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { renderWithProvider } from '@/testing/setup';

import type { BookSummary } from '../../api/get-books';
import { BookCard } from '../book-card';

const BOOK: BookSummary = {
  createdAt: '2026-01-01T00:00:00Z',
  description: 'Stat blocks and items for the Barovia arc.',
  id: '11111111-1111-1111-1111-111111111111',
  isPublic: false,
  isSystem: false,
  name: 'Curse of Strahd prep',
  owner: { username: 'mara' },
  role: 'owner',
  slug: null,
  updatedAt: '2026-06-27T00:00:00Z',
};

const SHARED: BookSummary = { ...BOOK, role: 'reader' };

function renderCard(book: BookSummary = BOOK) {
  return renderWithProvider(
    <MemoryRouter>
      <BookCard book={book} />
    </MemoryRouter>,
  );
}

describe('BookCard', () => {
  it('links the name to the book detail', () => {
    renderCard();

    expect(
      screen.getByRole('link', { name: 'Curse of Strahd prep' }),
    ).toHaveAttribute('href', `/account/books/${BOOK.id}`);
  });

  it('renders the description', () => {
    renderCard();
    expect(
      screen.getByText('Stat blocks and items for the Barovia arc.'),
    ).toBeInTheDocument();
  });

  it('omits the description when the book has none', () => {
    renderCard({ ...BOOK, description: null });
    expect(
      screen.queryByText('Stat blocks and items for the Barovia arc.'),
    ).not.toBeInTheDocument();
  });

  it('exposes labelled edit and delete actions', () => {
    renderCard();

    expect(
      screen.getByRole('button', { name: 'Edit Curse of Strahd prep' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Delete Curse of Strahd prep' }),
    ).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = renderCard();
    await expect(axe(container)).resolves.toHaveNoViolations();
  });

  it('does not call your own book shared', () => {
    renderCard();
    expect(screen.queryByText(/shared by/iu)).not.toBeInTheDocument();
  });

  it('does not call a system book shared', () => {
    renderCard({
      ...BOOK,
      isSystem: true,
      name: 'SRD 5.1',
      owner: null,
      role: 'reader',
      slug: 'srd-5.1',
    });
    expect(screen.queryByText(/shared by/iu)).not.toBeInTheDocument();
  });

  it('names who shared a book with you and offers no edit or delete', () => {
    renderCard(SHARED);

    expect(screen.getByText('Shared by mara')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Curse of Strahd prep' }),
    ).toHaveAttribute('href', `/account/books/${BOOK.id}`);
    expect(
      screen.queryByRole('button', { name: /^(?:delete|edit) /iu }),
    ).not.toBeInTheDocument();
  });

  it('has no accessibility violations when shared', async () => {
    const { container } = renderCard(SHARED);
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
