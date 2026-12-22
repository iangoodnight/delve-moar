import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { BrandMark } from '../brand-mark';

// the visible letters are separate aria-hidden spans ("D", "elve", "M",
// "oar"), so text queries target the parts; the accessible name comes from
// one visually hidden string, so it can be checked in both states (#647)

describe('BrandMark', () => {
  describe('asLink={false} (default)', () => {
    it('renders the wordmark without a router context', () => {
      // Crucially: no MemoryRouter wrapper. The unlinked variant must render
      // outside a router so it works in Storybook, isolated previews, etc.
      render(<BrandMark />);

      expect(screen.getByText('elve')).toBeInTheDocument();
      expect(screen.getByText('oar')).toBeInTheDocument();
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    it('shows only the initials when short', () => {
      render(<BrandMark short />);

      expect(screen.getByText('D')).toBeInTheDocument();
      expect(screen.getByText('M')).toBeInTheDocument();
      expect(screen.queryByText('elve')).not.toBeInTheDocument();
      expect(screen.queryByText('oar')).not.toBeInTheDocument();
    });
  });

  describe('asLink={true}', () => {
    it.each([false, true])(
      'links home, named exactly "DelveMoar Home", with short={%s}',
      (short) => {
        render(
          <MemoryRouter initialEntries={['/monsters']}>
            <BrandMark asLink short={short} />
          </MemoryRouter>,
        );

        const link = screen.getByRole('link');
        expect(link).toHaveAccessibleName('DelveMoar Home');
        expect(link).toHaveAttribute('href', '/');
      },
    );

    it.each([false, true])(
      'has no accessibility violations with short={%s}',
      async (short) => {
        const { container } = render(
          <MemoryRouter initialEntries={['/monsters']}>
            <BrandMark asLink short={short} />
          </MemoryRouter>,
        );

        await expect(axe(container)).resolves.toHaveNoViolations();
      },
    );

    it('marks the link as current when on the home route', () => {
      render(
        <MemoryRouter initialEntries={['/']}>
          <BrandMark asLink />
        </MemoryRouter>,
      );

      expect(screen.getByRole('link')).toHaveAttribute('aria-current', 'page');
    });

    it('does not set aria-current when away from home', () => {
      render(
        <MemoryRouter initialEntries={['/spells']}>
          <BrandMark asLink />
        </MemoryRouter>,
      );

      expect(screen.getByRole('link')).not.toHaveAttribute('aria-current');
    });
  });
});
