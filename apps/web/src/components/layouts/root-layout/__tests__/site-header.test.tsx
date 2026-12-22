import { screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProvider } from '@/testing/setup';

vi.mock(import('react-router-dom'), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useNavigation: () => actual.IDLE_NAVIGATION };
});

const { SiteHeader } = await import('../site-header');

describe('SiteHeader', () => {
  it('renders a banner landmark with the brand mark and primary nav', () => {
    renderWithProvider(
      <MemoryRouter>
        <SiteHeader />
      </MemoryRouter>,
    );

    const banner = screen.getByRole('banner');
    expect(banner).toBeInTheDocument();

    expect(
      within(banner).getByRole('link', { name: /delvemoar.*home/iu }),
    ).toBeInTheDocument();

    expect(
      within(banner).getByRole('navigation', { name: 'Primary' }),
    ).toBeInTheDocument();
  });

  it('shows an account menu trigger when anonymous', () => {
    renderWithProvider(
      <MemoryRouter>
        <SiteHeader />
      </MemoryRouter>,
    );

    const banner = screen.getByRole('banner');
    expect(
      within(banner).getByRole('button', { name: 'Account menu' }),
    ).toBeInTheDocument();
  });
});
