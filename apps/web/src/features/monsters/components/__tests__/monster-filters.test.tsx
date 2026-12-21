import { Theme } from '@radix-ui/themes';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';

import { TestAuthProviders } from '@/testing/auth-providers';

import { MonsterFilters } from '../monster-filters';

function renderFilters(initialEntry = '/monsters') {
  return render(
    <TestAuthProviders>
      <Theme>
        <MemoryRouter initialEntries={[initialEntry]}>
          <MonsterFilters />
          <SearchParamsProbe />
        </MemoryRouter>
      </Theme>
    </TestAuthProviders>,
  );
}

function searchParamsNode() {
  return screen.getByTestId('search-params');
}

// Render the URL search params into the DOM so tests can assert via DOM queries
// rather than capturing closures (which the React Compiler rightly rejects).
// The probe re-renders whenever the URL changes, so the testid node always
// reflects current URL state.
function SearchParamsProbe() {
  const [params] = useSearchParams();
  return <div data-testid="search-params">{params.toString()}</div>;
}

describe('MonsterFilters', () => {
  it('renders search, type, CR min, and CR max controls', () => {
    renderFilters();
    expect(
      screen.getByPlaceholderText(/search monsters/iu),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/type/iu)).toBeInTheDocument();
    expect(screen.getByLabelText(/cr min/iu)).toBeInTheDocument();
    expect(screen.getByLabelText(/cr max/iu)).toBeInTheDocument();
  });

  it('debounces search input updates to the URL', async () => {
    const user = userEvent.setup();
    renderFilters();

    await user.type(screen.getByPlaceholderText(/search monsters/iu), 'dragon');

    await waitFor(() => {
      expect(searchParamsNode()).toHaveTextContent('search=dragon');
    });
  });

  it('writes cr_min to the URL when typed', async () => {
    const user = userEvent.setup();
    renderFilters();

    await user.type(screen.getByLabelText(/cr min/iu), '5');

    await waitFor(() => {
      expect(searchParamsNode()).toHaveTextContent('cr_min=5');
    });
  });

  it('writes cr_max to the URL when typed', async () => {
    const user = userEvent.setup();
    renderFilters();

    await user.type(screen.getByLabelText(/cr max/iu), '20');

    await waitFor(() => {
      expect(searchParamsNode()).toHaveTextContent('cr_max=20');
    });
  });

  it('initializes the search input from the URL on mount', () => {
    renderFilters('/monsters?search=fiend');
    expect(screen.getByPlaceholderText(/search monsters/iu)).toHaveValue(
      'fiend',
    );
  });

  it('clears the input and search param on Escape', async () => {
    const user = userEvent.setup();
    renderFilters('/monsters?search=fiend');

    const input = screen.getByPlaceholderText(/search monsters/iu);
    expect(input).toHaveValue('fiend');

    await user.click(input);
    await user.keyboard('{Escape}');

    expect(input).toHaveValue('');
    await waitFor(() => {
      expect(searchParamsNode()).not.toHaveTextContent('search=');
    });
  });

  it('has no accessibility violations', async () => {
    const { container } = renderFilters();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('MonsterFilters — edition', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('switches the edition in the URL and remembers it', async () => {
    const user = userEvent.setup();
    renderFilters();

    await user.click(screen.getByRole('radio', { name: '2024' }));

    expect(searchParamsNode()).toHaveTextContent('edition=2024');
    expect(window.localStorage.getItem('delve-moar:edition')).toBe('"2024"');
  });

  it('reflects an edition from the URL', () => {
    renderFilters('/monsters?edition=2024');
    expect(screen.getByRole('radio', { name: '2024' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});
