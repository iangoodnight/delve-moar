import { useQueryClient } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppProvider } from '../provider';

const DARK_QUERY = '(prefers-color-scheme: dark)';

type ChangeListener = (event: Pick<MediaQueryListEvent, 'matches'>) => void;

// Probe component: useQueryClient() throws if no QueryClientProvider is in
// the tree, so successfully rendering the span proves the context is wired.
function QueryClientProbe() {
  useQueryClient();
  return <span data-testid="qc">provided</span>;
}

// a matchMedia whose dark-scheme answer the test controls; the returned
// setter flips it and notifies subscribers the way a system change would.
function stubColorScheme(prefersDark: boolean) {
  let dark = prefersDark;
  const listeners = new Set<ChangeListener>();
  vi.stubGlobal('matchMedia', (query: string) => {
    return {
      get matches() {
        return query === DARK_QUERY && dark;
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: ChangeListener) => {
        listeners.add(listener);
      },
      removeEventListener: (_type: string, listener: ChangeListener) => {
        listeners.delete(listener);
      },
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    };
  });
  return (nextDark: boolean) => {
    dark = nextDark;
    for (const listener of listeners) {
      listener({ matches: nextDark });
    }
  };
}

function rootTheme() {
  const root = document.querySelector('.radix-themes');
  if (!root) {
    throw new Error('no root Radix theme rendered');
  }
  return root;
}

describe('AppProvider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders its children', () => {
    render(
      <AppProvider>
        <span>child content</span>
      </AppProvider>,
    );
    expect(screen.getByText('child content')).toBeInTheDocument();
  });

  it('provides a QueryClient via React Query context', () => {
    render(
      <AppProvider>
        <QueryClientProbe />
      </AppProvider>,
    );
    expect(screen.getByTestId('qc')).toHaveTextContent('provided');
  });

  it('renders dark when the system prefers dark', () => {
    stubColorScheme(true);
    render(<AppProvider>content</AppProvider>);
    expect(rootTheme()).toHaveClass('dark');
  });

  it('renders light when the system does not prefer dark', () => {
    stubColorScheme(false);
    render(<AppProvider>content</AppProvider>);
    expect(rootTheme()).toHaveClass('light');
  });

  it('follows a system change without a reload', () => {
    const setDark = stubColorScheme(false);
    render(<AppProvider>content</AppProvider>);
    expect(rootTheme()).toHaveClass('light');

    act(() => {
      setDark(true);
    });
    expect(rootTheme()).toHaveClass('dark');
  });
});
