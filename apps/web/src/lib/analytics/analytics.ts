import { environment } from '@/config/environment';

// thin seam over Plausible so features never touch the global directly. Inert
// until VITE_APP_ANALYTICS_DOMAIN is set (unset in dev, CI, tests), and skipped
// entirely when the visitor sends Do Not Track. Plausible is cookieless and
// collects no PII; what is and is not collected lives in docs/analytics.md.

declare global {
  // legacy DNT signal some older browsers expose on window
  var doNotTrack: string | null | undefined;
  // injected by the Plausible script once loaded; absent until then
  var plausible:
    | ((
        event: string,
        options?: { props?: Record<string, boolean | number | string> },
      ) => void)
    | undefined;
}

// respect an explicit Do Not Track signal from the browser
function doNotTrackEnabled(): boolean {
  return (
    navigator.doNotTrack === '1' ||
    navigator.doNotTrack === 'yes' ||
    globalThis.doNotTrack === '1'
  );
}

let initialized = false;

export function initAnalytics(): void {
  if (
    initialized ||
    environment.ANALYTICS_DOMAIN === undefined ||
    doNotTrackEnabled()
  ) {
    return;
  }
  // Plausible's script auto-tracks pageviews and hooks the History API, so SPA
  // route changes are counted without wiring the router.
  const script = document.createElement('script');
  script.defer = true;
  script.dataset['domain'] = environment.ANALYTICS_DOMAIN;
  script.src = environment.ANALYTICS_SRC;
  document.head.append(script);
  initialized = true;
}

// custom-event seam for later activation/retention events; a no-op until the
// script has loaded (disabled, DNT, or not yet ready)
export function trackEvent(
  name: string,
  props?: Record<string, boolean | number | string>,
): void {
  globalThis.plausible?.(name, props ? { props } : undefined);
}
