import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import type { Edition } from '@/constants/editions';

import { EditionBadge } from '../edition-badge';
import { EditionToggle } from '../edition-toggle';

describe('EditionToggle', () => {
  it('marks the current edition and reports a change', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(edition: Edition) => void>();
    render(
      <Theme>
        <EditionToggle onChange={onChange} value="2014" />
      </Theme>,
    );

    expect(
      screen.getByRole('group', { name: 'Rules edition' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '2014' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await user.click(screen.getByRole('radio', { name: '2024' }));
    expect(onChange).toHaveBeenCalledWith('2024');
  });

  it('takes its accessible name from a visible label when given one', () => {
    render(
      <Theme>
        <EditionToggle
          label="Edition"
          onChange={vi.fn<(edition: Edition) => void>()}
          value="2014"
        />
      </Theme>,
    );
    expect(screen.getByText('Edition')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Edition' })).toBeInTheDocument();
  });

  it('has no accessibility violations', async () => {
    const { container } = render(
      <Theme>
        <EditionToggle
          onChange={vi.fn<(edition: Edition) => void>()}
          value="2024"
        />
      </Theme>,
    );
    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});

describe('EditionBadge', () => {
  it('labels an SRD entry with its edition', () => {
    render(
      <Theme>
        <EditionBadge edition="2024" />
      </Theme>,
    );
    expect(screen.getByText('2024')).toBeInTheDocument();
    expect(screen.getByText(/rules/u)).toBeInTheDocument();
  });

  it('renders nothing for homebrew', () => {
    const { container } = render(
      <Theme>
        <EditionBadge edition={null} />
      </Theme>,
    );
    expect(container.querySelector('.rt-Badge')).toBeNull();
  });
});
