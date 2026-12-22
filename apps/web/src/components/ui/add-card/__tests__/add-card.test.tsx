import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MouseEventHandler } from 'react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import { AddCard } from '../add-card';

describe('AddCard', () => {
  it('renders a button named by its label', () => {
    render(<AddCard label="New book" />);

    expect(
      screen.getByRole('button', { name: 'New book' }),
    ).toBeInTheDocument();
  });

  it('defaults to type="button" so it never submits a surrounding form', () => {
    render(<AddCard label="New book" />);

    expect(screen.getByRole('button', { name: 'New book' })).toHaveAttribute(
      'type',
      'button',
    );
  });

  it('passes handlers and the ref through, so it can be a dialog trigger', async () => {
    const user = userEvent.setup();
    const handleClick = vi.fn<MouseEventHandler<HTMLButtonElement>>();
    const ref = createRef<HTMLButtonElement>();
    render(<AddCard label="New book" onClick={handleClick} ref={ref} />);

    await user.click(screen.getByRole('button', { name: 'New book' }));
    expect(handleClick).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: 'click' }),
    );
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
  });

  it('merges an incoming className', () => {
    render(<AddCard className="extra" label="New book" />);

    expect(screen.getByRole('button', { name: 'New book' })).toHaveClass(
      'extra',
    );
  });

  it('has no accessibility violations', async () => {
    const { container } = render(<AddCard label="New book" />);
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
