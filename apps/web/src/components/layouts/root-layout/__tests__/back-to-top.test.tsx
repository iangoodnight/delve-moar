import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import { renderWithProvider } from '@/testing/setup';

import { BackToTop } from '../back-to-top';

const TARGET_ID = 'page';
const SCREEN_HEIGHT = 800;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function scrollWindowTo(y: number) {
  vi.stubGlobal('scrollY', y);
  act(() => {
    window.dispatchEvent(new Event('scroll'));
  });
}

// a window SCREEN_HEIGHT tall, scrolled to y, whose scrollTo the test reads
function renderScrolledTo(y: number) {
  vi.stubGlobal('innerHeight', SCREEN_HEIGHT);
  vi.stubGlobal('scrollY', y);
  const scrollTo = vi.fn();
  vi.stubGlobal('scrollTo', scrollTo);
  const view = renderWithProvider(
    <>
      <main id={TARGET_ID} tabIndex={-1}>
        Page contents
      </main>
      <BackToTop focusTargetId={TARGET_ID} />
    </>,
  );
  return { scrollTo, ...view };
}

function stubPrefersReducedMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === REDUCED_MOTION,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

describe('BackToTop', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stays hidden until the reader is two screens down', () => {
    renderScrolledTo(0);

    expect(
      screen.queryByRole('button', { name: 'Back to top' }),
    ).not.toBeInTheDocument();

    scrollWindowTo(SCREEN_HEIGHT * 2 - 1);

    expect(
      screen.queryByRole('button', { name: 'Back to top' }),
    ).not.toBeInTheDocument();

    scrollWindowTo(SCREEN_HEIGHT * 2);

    expect(
      screen.getByRole('button', { name: 'Back to top' }),
    ).toBeInTheDocument();
  });

  it('returns to the top and moves focus to the page', async () => {
    const user = userEvent.setup();
    const { scrollTo } = renderScrolledTo(SCREEN_HEIGHT * 3);

    await user.click(screen.getByRole('button', { name: 'Back to top' }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('jumps without scrolling smoothly when the reader prefers less motion', async () => {
    stubPrefersReducedMotion();
    const user = userEvent.setup();
    const { scrollTo } = renderScrolledTo(SCREEN_HEIGHT * 3);

    await user.click(screen.getByRole('button', { name: 'Back to top' }));

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
  });

  it('hides once the reader is back near the top', () => {
    renderScrolledTo(SCREEN_HEIGHT * 3);

    scrollWindowTo(0);

    expect(
      screen.queryByRole('button', { name: 'Back to top' }),
    ).not.toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = renderScrolledTo(SCREEN_HEIGHT * 3);

    expect(await axe(container)).toHaveNoViolations();
  });
});
