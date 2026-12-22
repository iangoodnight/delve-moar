import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  isPreloadError,
  trackPreloadErrors,
  tryClaimReload,
} from '../preload-errors';

// what vite's preload helper dispatches before it throws the same error
function firePreloadError(error: Error) {
  dispatchEvent(
    Object.assign(new Event('vite:preloadError', { cancelable: true }), {
      payload: error,
    }),
  );
}

describe('isPreloadError', () => {
  beforeAll(() => {
    trackPreloadErrors();
  });

  it('knows an error the preload helper reported', () => {
    const error = new Error('Failed to fetch dynamically imported module');
    firePreloadError(error);

    expect(isPreloadError(error)).toBe(true);
  });

  it('leaves other errors alone', () => {
    expect(isPreloadError(new Error('boom'))).toBe(false);
    expect(isPreloadError('boom')).toBe(false);
    expect(isPreloadError(null)).toBe(false);
  });
});

describe('claimReload', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('allows one reload, then none until the window passes', () => {
    sessionStorage.clear();

    expect(tryClaimReload(sessionStorage, 100_000)).toBe(true);
    expect(tryClaimReload(sessionStorage, 105_000)).toBe(false);
    expect(tryClaimReload(sessionStorage, 110_000)).toBe(true);
  });

  it('allows a reload after the clock was set back', () => {
    sessionStorage.clear();

    expect(tryClaimReload(sessionStorage, 100_000)).toBe(true);
    expect(tryClaimReload(sessionStorage, 50_000)).toBe(true);
  });

  it('never reloads without storage', () => {
    const broken = {
      getItem: () => {
        throw new Error('storage is off');
      },
    } as unknown as Storage;

    expect(tryClaimReload(broken, 100_000)).toBe(false);
  });

  it('never reloads where the browser blocks site storage', () => {
    // reading the property itself throws then
    vi.spyOn(globalThis, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('Access is denied', 'SecurityError');
    });

    expect(tryClaimReload()).toBe(false);
  });
});
