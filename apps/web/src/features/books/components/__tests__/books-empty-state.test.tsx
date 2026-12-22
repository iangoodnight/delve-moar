import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { renderWithProvider } from '@/testing/setup';

import { BooksEmptyState } from '../books-empty-state';

describe('BooksEmptyState', () => {
  it('renders the heading and call to action', () => {
    renderWithProvider(<BooksEmptyState />);

    expect(
      screen.getByRole('heading', { name: 'No books yet' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /create your first book/iu }),
    ).toBeInTheDocument();
  });

  it('opens the create dialog from the call to action', async () => {
    const user = userEvent.setup();
    renderWithProvider(<BooksEmptyState />);

    await user.click(
      screen.getByRole('button', { name: /create your first book/iu }),
    );
    await expect(screen.findByRole('dialog')).resolves.toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = renderWithProvider(<BooksEmptyState />);
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
