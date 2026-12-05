import { BookOpenIcon } from '@phosphor-icons/react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { EmptyState } from '../empty-state';

describe('EmptyState', () => {
  it('renders the title as a level-2 heading with the description', () => {
    render(
      <EmptyState
        description="Create your first one."
        icon={BookOpenIcon}
        title="No books yet"
      />,
    );

    expect(
      screen.getByRole('heading', { level: 2, name: 'No books yet' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Create your first one.')).toBeInTheDocument();
  });

  it('renders the action when one is given', () => {
    render(
      <EmptyState
        action={<button type="button">Create</button>}
        description="Create your first one."
        icon={BookOpenIcon}
        title="No books yet"
      />,
    );

    expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument();
  });

  it('hides the icon from assistive tech', () => {
    const { container } = render(
      <EmptyState
        description="Create your first one."
        icon={BookOpenIcon}
        title="No books yet"
      />,
    );

    expect(container.querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });
});
