import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LoadMoreSentinel } from '../load-more-sentinel';

// an IntersectionObserver the test drives. like the real one, it reports the
// current state when it starts observing and again when the reader scrolls;
// a page landing moves the sentinel without a report, since a real observer
// only notices on its next pass, after the landing render's effects have run.
function stubIntersectionObserver() {
  let isIntersecting = false;
  const callbacks = new Set<IntersectionObserverCallback>();
  function report(callback: IntersectionObserverCallback) {
    callback(
      [{ isIntersecting } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
  }
  function scrollTo(isInView: boolean) {
    isIntersecting = isInView;
    act(() => {
      callbacks.forEach(report);
    });
  }
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      readonly callback: IntersectionObserverCallback;

      constructor(callback: IntersectionObserverCallback) {
        this.callback = callback;
      }

      disconnect() {
        callbacks.delete(this.callback);
      }

      observe() {
        callbacks.add(this.callback);
        report(this.callback);
      }

      takeRecords() {
        return [];
      }

      unobserve() {
        callbacks.delete(this.callback);
      }
    },
  );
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
