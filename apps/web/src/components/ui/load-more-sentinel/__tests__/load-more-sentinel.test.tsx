import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LoadMoreSentinel } from '../load-more-sentinel';

// an empty rect, all a stub entry needs for the bounds it does not measure
const EMPTY_RECT: DOMRectReadOnly = {
  bottom: 0,
  height: 0,
  left: 0,
  right: 0,
  toJSON: () => ({}),
  top: 0,
  width: 0,
  x: 0,
  y: 0,
};

// an IntersectionObserver the test drives. like the real one, it reports the
// current state when it starts observing and again when the reader scrolls;
// a page landing moves the sentinel without a report, since a real observer
// only notices on its next pass, after the landing render's effects have run.
function stubIntersectionObserver() {
  let isIntersecting = false;
  const observers = new Set<StubObserver>();
  class StubObserver implements IntersectionObserver {
    readonly callback: IntersectionObserverCallback;
    readonly root = null;
    readonly rootMargin = '';
    readonly scrollMargin = '';
    readonly thresholds: readonly number[] = [];

    constructor(callback: IntersectionObserverCallback) {
      this.callback = callback;
    }

    disconnect() {
      observers.delete(this);
    }

    observe() {
      observers.add(this);
      report(this);
    }

    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }

    unobserve() {
      observers.delete(this);
    }
  }
  function report(observer: StubObserver) {
    observer.callback(
      [
        {
          boundingClientRect: EMPTY_RECT,
          intersectionRatio: isIntersecting ? 1 : 0,
          intersectionRect: EMPTY_RECT,
          isIntersecting,
          rootBounds: null,
          target: document.body,
          time: 0,
        },
      ],
      observer,
    );
  }
  function scrollTo(isInView: boolean) {
    isIntersecting = isInView;
    act(() => {
      observers.forEach(report);
    });
  }
  vi.stubGlobal('IntersectionObserver', StubObserver);
  return {
    pushOut: () => {
      isIntersecting = false;
    },
    scrollIn: () => {
      scrollTo(true);
    },
  };
}

describe('LoadMoreSentinel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads more once it nears the viewport', () => {
    const viewport = stubIntersectionObserver();
    const onLoadMore = vi.fn<() => void>();
    render(
      <LoadMoreSentinel hasMore isLoading={false} onLoadMore={onLoadMore} />,
    );

    expect(onLoadMore).not.toHaveBeenCalled();

    viewport.scrollIn();

    expect(onLoadMore).toHaveBeenCalledExactlyOnceWith();
  });

  it('waits while a page is loading and stops when there is no more', () => {
    const viewport = stubIntersectionObserver();
    const onLoadMore = vi.fn<() => void>();
    const { rerender } = render(
      <LoadMoreSentinel hasMore isLoading onLoadMore={onLoadMore} />,
    );

    viewport.scrollIn();
    rerender(
      <LoadMoreSentinel
        hasMore={false}
        isLoading={false}
        onLoadMore={onLoadMore}
      />,
    );

    expect(onLoadMore).not.toHaveBeenCalled();
  });

  it('asks for the next page when one lands with the sentinel still in view', () => {
    const viewport = stubIntersectionObserver();
    const onLoadMore = vi.fn<() => void>();
    const { rerender } = render(
      <LoadMoreSentinel hasMore isLoading={false} onLoadMore={onLoadMore} />,
    );

    viewport.scrollIn();
    expect(onLoadMore).toHaveBeenCalledExactlyOnceWith();
    onLoadMore.mockClear();
    rerender(<LoadMoreSentinel hasMore isLoading onLoadMore={onLoadMore} />);
    rerender(
      <LoadMoreSentinel hasMore isLoading={false} onLoadMore={onLoadMore} />,
    );

    expect(onLoadMore).toHaveBeenCalledExactlyOnceWith();
  });

  it('waits for a scroll when the new page pushes it out of view', () => {
    const viewport = stubIntersectionObserver();
    const onLoadMore = vi.fn<() => void>();
    const { rerender } = render(
      <LoadMoreSentinel hasMore isLoading={false} onLoadMore={onLoadMore} />,
    );

    viewport.scrollIn();
    rerender(<LoadMoreSentinel hasMore isLoading onLoadMore={onLoadMore} />);
    viewport.pushOut();
    rerender(
      <LoadMoreSentinel hasMore isLoading={false} onLoadMore={onLoadMore} />,
    );

    expect(onLoadMore).toHaveBeenCalledExactlyOnceWith();
    onLoadMore.mockClear();

    viewport.scrollIn();

    expect(onLoadMore).toHaveBeenCalledExactlyOnceWith();
  });

  it('hides itself from assistive tech', () => {
    stubIntersectionObserver();
    const { container } = render(
      <LoadMoreSentinel
        hasMore
        isLoading={false}
        onLoadMore={vi.fn<() => void>()}
      />,
    );

    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });
});
