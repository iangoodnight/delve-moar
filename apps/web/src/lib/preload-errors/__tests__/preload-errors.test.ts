import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  isPreloadError,
  trackPreloadErrors,
  tryClaimReload,
} from '../preload-errors';

// clock readings in ms, around the ten-second reload window
const FIRST_CLAIM = 100_000;
const FIVE_SECONDS_LATER = 105_000;
const TEN_SECONDS_LATER = 110_000;
const CLOCK_SET_BACK = 50_000;

// what Vite's preload helper dispatches before it throws the same error
function firePreloadError(error: Readonly<Error>) {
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

    expect(tryClaimReload(sessionStorage, FIRST_CLAIM)).toBe(true);
    expect(tryClaimReload(sessionStorage, FIVE_SECONDS_LATER)).toBe(false);
    expect(tryClaimReload(sessionStorage, TEN_SECONDS_LATER)).toBe(true);
  });

  it('allows a reload after the clock was set back', () => {
    sessionStorage.clear();

    expect(tryClaimReload(sessionStorage, FIRST_CLAIM)).toBe(true);
    expect(tryClaimReload(sessionStorage, CLOCK_SET_BACK)).toBe(true);
  });

  it('never reloads without storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage is off');
    });

    expect(tryClaimReload(sessionStorage, FIRST_CLAIM)).toBe(false);
  });

  it('never reloads where the browser blocks site storage', () => {
    // reading the property itself throws then
    vi.spyOn(globalThis, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('Access is denied', 'SecurityError');
    });

    expect(tryClaimReload()).toBe(false);
  });
});
