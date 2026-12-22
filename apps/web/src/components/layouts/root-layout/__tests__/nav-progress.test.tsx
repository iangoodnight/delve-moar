import { render } from '@testing-library/react';
import type { Location, Navigation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NavProgress } from '../nav-progress';

// each test sets the navigation it renders under, from beforeEach on
vi.mock(import('react-router-dom'), async (importOriginal) => ({
  ...(await importOriginal()),
  useNavigation: vi.fn<() => Navigation>(),
}));

const { NavigationType, useNavigation } = await import('react-router-dom');
const mockedUseNavigation = vi.mocked(useNavigation);

// where a navigation in flight is headed
const ROOT: Location = {
  hash: '',
  key: 'default',
  pathname: '/',
  search: '',
  state: null,
};

// each navigation state whole, as react router reports it
const NAVIGATIONS: Readonly<Record<Navigation['state'], Navigation>> = {
  idle: {
    formAction: undefined,
    formData: undefined,
    formEncType: undefined,
    formMethod: undefined,
    historyAction: undefined,
    json: undefined,
    location: undefined,
    matches: undefined,
    state: 'idle',
    text: undefined,
  },
  loading: {
    formAction: undefined,
    formData: undefined,
    formEncType: undefined,
    formMethod: undefined,
    historyAction: NavigationType.Push,
    json: undefined,
    location: ROOT,
    matches: [],
    state: 'loading',
    text: undefined,
  },
  submitting: {
    formAction: '/',
    formData: undefined,
    formEncType: 'application/x-www-form-urlencoded',
    formMethod: 'POST',
    historyAction: NavigationType.Push,
    json: undefined,
    location: ROOT,
    matches: [],
    state: 'submitting',
    text: undefined,
  },
};

function nav(state: Navigation['state']): Navigation {
  return NAVIGATIONS[state];
}

beforeEach(() => {
  vi.useFakeTimers();
  mockedUseNavigation.mockReturnValue(nav('idle'));
});

afterEach(() => {
  vi.useRealTimers();
  mockedUseNavigation.mockReset();
});

describe('NavProgress', () => {
  it('starts in the idle phase', () => {
    const { container } = render(<NavProgress />);
    const root = container.firstElementChild;

    expect(root).toHaveAttribute('data-phase', 'idle');
    expect(root).toHaveAttribute('aria-hidden', 'true');
  });

  it('transitions to loading when the navigation enters the loading state', () => {
    mockedUseNavigation.mockReturnValue(nav('loading'));
    const { container } = render(<NavProgress />);

    expect(container.firstElementChild).toHaveAttribute(
      'data-phase',
      'loading',
    );
  });

  it('runs completing -> idle after the loading state ends', () => {
    mockedUseNavigation.mockReturnValue(nav('loading'));
    const { container, rerender } = render(<NavProgress />);

    expect(container.firstElementChild).toHaveAttribute(
      'data-phase',
      'loading',
    );

    mockedUseNavigation.mockReturnValue(nav('idle'));
    rerender(<NavProgress />);
    expect(container.firstElementChild).toHaveAttribute(
      'data-phase',
      'completing',
    );
    const loadingDurationMs = 350;
    vi.advanceTimersByTime(loadingDurationMs);
    expect(container.firstElementChild).toHaveAttribute('data-phase', 'idle');
  });

  it('stays idle if the navigation never reaches loading', () => {
    mockedUseNavigation.mockReturnValue(nav('idle'));
    const { container, rerender } = render(<NavProgress />);

    mockedUseNavigation.mockReturnValue(nav('submitting'));
    rerender(<NavProgress />);

    expect(container.firstElementChild).toHaveAttribute('data-phase', 'idle');
  });
});
