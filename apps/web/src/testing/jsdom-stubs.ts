// browser apis jsdom lacks, stubbed before any test runs. setup.ts loads this
// module first, so the stubs sit apart from the helpers it exports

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
  disconnect() {
    /* no-op */
  }
  observe() {
    /* no-op */
  }
  takeRecords() {
    return [];
  }
  unobserve() {
    /* no-op */
  }
}

Object.defineProperty(globalThis, 'IntersectionObserver', {
  configurable: true,
  value: StubIntersectionObserver,
  writable: true,
});

// jsdom does not implement ResizeObserver either. Several Radix Themes
// components (Select, ScrollArea) instantiate one on mount and crash without
// it. Same shape as the IntersectionObserver stub.
class StubResizeObserver {
  disconnect() {
    /* no-op */
  }
  observe() {
    /* no-op */
  }
  unobserve() {
    /* no-op */
  }
}

Object.defineProperty(globalThis, 'ResizeObserver', {
  value: StubResizeObserver,
  writable: true,
});

// width queries answer from jsdom's window (1024 wide), as a browser that size
// would, so breakpoint layouts render as they do there; nothing else matches
const WIDTH_QUERY = /^\((?<bound>max|min)-width:\s*(?<px>\d+)px\)$/u;

function doesMatchWidthQuery(query: string): boolean {
  const { bound, px } = WIDTH_QUERY.exec(query.trim())?.groups ?? {};
  if (bound === undefined || px === undefined) {
    return false;
  }
  return bound === 'min' ? innerWidth >= Number(px) : innerWidth <= Number(px);
}

// jsdom does not implement matchMedia. sonner's <Toaster theme="system" />
// calls it on mount, so without this stub every renderWithProvider tree
// (AppProvider mounts the Toaster) throws.
function stubMatchMedia(query: string): MediaQueryList {
  return {
    addEventListener: () => undefined,
    /* eslint-disable-next-line @typescript-eslint/no-deprecated -- legacy MQL
       listener API: deprecated, but the MediaQueryList type requires it */
    addListener: () => undefined,
    dispatchEvent: () => false,
    matches: doesMatchWidthQuery(query),
    media: query,
    onchange: null,
    removeEventListener: () => undefined,
    /* eslint-disable-next-line @typescript-eslint/no-deprecated -- legacy MQL
       listener API: deprecated, but the MediaQueryList type requires it */
    removeListener: () => undefined,
  };
}

Object.defineProperty(globalThis, 'matchMedia', {
  value: stubMatchMedia,
  writable: true,
});

// jsdom implements neither Pointer Capture nor scrollIntoView, which Radix's
// menu/dialog primitives call during open/close interactions.
Object.defineProperties(Element.prototype, {
  hasPointerCapture: { value: () => false, writable: true },
  releasePointerCapture: { value: () => undefined, writable: true },
  scrollIntoView: { value: () => undefined, writable: true },
  setPointerCapture: { value: () => undefined, writable: true },
});
