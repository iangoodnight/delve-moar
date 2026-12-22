import { screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProvider } from '@/testing/setup';

vi.mock(import('react-router-dom'), async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useNavigation: () => actual.IDLE_NAVIGATION };
});

const { RootLayout } = await import('../root-layout');

describe('RootLayout', () => {
  it('renders the site header and the children inside <main>', () => {
    renderWithProvider(
      <MemoryRouter>
        <RootLayout>
          <p>Page contents</p>
        </RootLayout>
      </MemoryRouter>,
    );

    expect(screen.getByRole('banner')).toBeInTheDocument();

    const main = screen.getByRole('main');
    expect(main).toBeInTheDocument();
    expect(main).toHaveTextContent('Page contents');
  });
});
