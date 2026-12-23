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
        options?: Readonly<{
          props?: Readonly<Record<string, boolean | number | string>>;
        }>,
      ) => void)
    | undefined;
}

// respect an explicit Do Not Track signal from the browser
function isDoNotTrackEnabled(): boolean {
  return (
    navigator.doNotTrack === '1' ||
    navigator.doNotTrack === 'yes' ||
    globalThis.doNotTrack === '1'
  );
}

// the injected script marks analytics as started, so a second call finds it
const SCRIPT_ID = 'plausible-script';

export function initAnalytics(): void {
  if (
    environment.ANALYTICS_DOMAIN === undefined ||
    document.querySelector(`#${SCRIPT_ID}`) !== null ||
    isDoNotTrackEnabled()
  ) {
    return;
  }
  // Plausible's script auto-tracks pageviews and hooks the History API, so SPA
  // route changes are counted without wiring the router.
  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.defer = true;
  script.dataset['domain'] = environment.ANALYTICS_DOMAIN;
  script.src = environment.ANALYTICS_SRC;
  document.head.append(script);
}

// custom-event seam for later activation/retention events; a no-op until the
// script has loaded (disabled, DNT, or not yet ready)
export function trackEvent(
  name: string,
  props?: Readonly<Record<string, boolean | number | string>>,
): void {
  globalThis.plausible?.(name, props ? { props } : undefined);
}
