// errors from vite's preload helper: a chunk or stylesheet that failed to load,
// most often one a newer deploy replaced while this tab was open
const preloadErrors = new WeakSet<object>();

const RELOAD_KEY = 'dm:preload-reload-at';
// a reload that fails again this soon means the asset is gone for good
const RELOAD_WINDOW_MS = 10_000;

export function isPreloadError(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && preloadErrors.has(error)
  );
}

export function reloadPage(): void {
  location.reload();
}

// the helper fires the event before it throws, so register this before the
// first lazy import
export function trackPreloadErrors(
  target: Pick<Window, 'addEventListener'> = globalThis,
): void {
  target.addEventListener('vite:preloadError', (event) => {
    preloadErrors.add(event.payload);
  });
}

// at most one reload per window, so a missing asset ends on the error page
// instead of reloading forever; without storage, never
export function tryClaimReload(
  storage?: Storage,
  now: number = Date.now(),
): boolean {
  try {
    // reading sessionStorage throws where the browser blocks site storage
    const store = storage ?? globalThis.sessionStorage;
    if (isWithinReloadWindow(now, store.getItem(RELOAD_KEY))) return false;
    store.setItem(RELOAD_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

// a clock set back since the last reload doesn't hold this one up
function isWithinReloadWindow(now: number, lastReloadAt: string | null) {
  const elapsed = now - Number(lastReloadAt);
  return elapsed >= 0 && elapsed < RELOAD_WINDOW_MS;
}
