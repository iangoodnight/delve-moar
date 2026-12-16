import '@testing-library/jest-dom/vitest';
import 'vitest-axe/extend-expect';
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { beforeEach, expect } from 'vitest';
import * as axeMatchers from 'vitest-axe/matchers';

import { AppProvider } from '@/app/provider';
import { notify } from '@/lib/notifications';

expect.extend(axeMatchers);

// sonner keeps open toasts in module state and replays them into the next
// Toaster to mount, from a timer outside act. start every test with none
beforeEach(() => {
  notify.dismiss();
});

// jsdom does not implement the Canvas API. axe-core calls getContext during
// color-contrast checks, which triggers a "not implemented" warning. Stub it
// out to keep test output clean.
Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
  value: () => null,
});

// jsdom does not implement IntersectionObserver. Components that use it
// (e.g., LoadMoreSentinel under the infinite lists) crash on mount without
// this stub. observe/unobserve/disconnect are no-ops; tests that need to
// drive intersection events swap in their own with vi.stubGlobal, which is
// why the property stays configurable.
class StubIntersectionObserver {
  observe() {
    /* no-op */
  }
  unobserve() {
    /* no-op */
  }
  disconnect() {
    /* no-op */
  }
  takeRecords() {
    return [];
  }
}

Object.defineProperty(globalThis, 'IntersectionObserver', {
  configurable: true,
  writable: true,
  value: StubIntersectionObserver,
});

// jsdom does not implement ResizeObserver either. Several Radix Themes
// components (Select, ScrollArea) instantiate one on mount and crash without
// it. Same shape as the IntersectionObserver stub.
class StubResizeObserver {
  observe() {
    /* no-op */
  }
  unobserve() {
    /* no-op */
  }
  disconnect() {
    /* no-op */
  }
}

Object.defineProperty(globalThis, 'ResizeObserver', {
  writable: true,
  value: StubResizeObserver,
});

// width queries answer from jsdom's window (1024 wide), as a browser that size
// would, so breakpoint layouts render as they do there; nothing else matches
const WIDTH_QUERY = /^\((min|max)-width:\s*(\d+)px\)$/;

function matchesWidthQuery(query: string): boolean {
  const [, bound, px] = WIDTH_QUERY.exec(query.trim()) ?? [];
  if (bound === undefined || px === undefined) {
    return false;
  }
  return bound === 'min'
    ? globalThis.innerWidth >= Number(px)
    : globalThis.innerWidth <= Number(px);
}

// jsdom does not implement matchMedia. sonner's <Toaster theme="system" />
// calls it on mount, so without this stub every renderWithProvider tree
// (AppProvider mounts the Toaster) throws.
function stubMatchMedia(query: string): MediaQueryList {
  return {
    matches: matchesWidthQuery(query),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    /* eslint-disable @typescript-eslint/no-deprecated -- legacy MQL listener
       API: deprecated, but the MediaQueryList type still requires it */
    addListener: () => undefined,
    removeListener: () => undefined,
    /* eslint-enable @typescript-eslint/no-deprecated -- end of legacy API */
    dispatchEvent: () => false,
  };
}

Object.defineProperty(globalThis, 'matchMedia', {
  writable: true,
  value: stubMatchMedia,
});

// jsdom implements neither Pointer Capture nor scrollIntoView, which Radix's
// menu/dialog primitives call during open/close interactions.
Object.defineProperty(Element.prototype, 'hasPointerCapture', {
  writable: true,
  value: () => false,
});
Object.defineProperty(Element.prototype, 'setPointerCapture', {
  writable: true,
  value: () => undefined,
});
Object.defineProperty(Element.prototype, 'releasePointerCapture', {
  writable: true,
  value: () => undefined,
});
Object.defineProperty(Element.prototype, 'scrollIntoView', {
  writable: true,
  value: () => undefined,
});

export function renderWithProvider(ui: React.ReactElement) {
  return render(ui, { wrapper: AppProvider });
}

// retry-free client for tests that need one in context without AppProvider
export function createTestQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}
