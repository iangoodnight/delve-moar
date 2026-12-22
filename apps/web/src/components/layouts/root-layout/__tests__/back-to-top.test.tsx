import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

import { renderWithProvider } from '@/testing/setup';

import { BackToTop } from '../back-to-top';

const TARGET_ID = 'page';
const SCREEN_HEIGHT = 800;
// the button shows from two screens down
const SCREENS_TO_SHOW = 2;
const SHOW_AT = SCREEN_HEIGHT * SCREENS_TO_SHOW;
const WELL_DOWN = SHOW_AT + SCREEN_HEIGHT;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

// a window SCREEN_HEIGHT tall, scrolled to y, whose scrollTo the test reads
function renderScrolledTo(y: number) {
  vi.stubGlobal('innerHeight', SCREEN_HEIGHT);
  vi.stubGlobal('scrollY', y);
  const scrollTo = vi.fn<(options?: ScrollToOptions) => void>();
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

function scrollWindowTo(y: number) {
  vi.stubGlobal('scrollY', y);
  act(() => {
    dispatchEvent(new Event('scroll'));
  });
}

function stubPrefersReducedMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    addEventListener: () => undefined,
    addListener: () => undefined,
    dispatchEvent: () => false,
    matches: query === REDUCED_MOTION,
    media: query,
    onchange: null,
    removeEventListener: () => undefined,
    removeListener: () => undefined,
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

    scrollWindowTo(SHOW_AT - 1);

    expect(
      screen.queryByRole('button', { name: 'Back to top' }),
    ).not.toBeInTheDocument();

    scrollWindowTo(SHOW_AT);

    expect(
      screen.getByRole('button', { name: 'Back to top' }),
    ).toBeInTheDocument();
  });

  it('returns to the top and moves focus to the page', async () => {
    const user = userEvent.setup();
    const { scrollTo } = renderScrolledTo(WELL_DOWN);

    await user.click(screen.getByRole('button', { name: 'Back to top' }));

    expect(scrollTo).toHaveBeenCalledWith({ behavior: 'smooth', top: 0 });
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('jumps without scrolling smoothly when the reader prefers less motion', async () => {
    stubPrefersReducedMotion();
    const user = userEvent.setup();
    const { scrollTo } = renderScrolledTo(WELL_DOWN);

    await user.click(screen.getByRole('button', { name: 'Back to top' }));

    expect(scrollTo).toHaveBeenCalledWith({ behavior: 'auto', top: 0 });
  });

  it('hides once the reader is back near the top', () => {
    renderScrolledTo(WELL_DOWN);

    scrollWindowTo(0);

    expect(
      screen.queryByRole('button', { name: 'Back to top' }),
    ).not.toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = renderScrolledTo(WELL_DOWN);

    await expect(axe(container)).resolves.toHaveNoViolations();
  });
});
