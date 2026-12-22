import '@radix-ui/themes/styles.css';
import '@/styles/index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { environment } from '@/config/environment';
import { initAnalytics } from '@/lib/analytics';
import { captureError, initMonitoring } from '@/lib/monitoring';
import { trackPreloadErrors } from '@/lib/preload-errors';

import { App } from './app';

// initialize error tracking + analytics before the app renders; each is a
// no-op until its env var is set
initMonitoring();
initAnalytics();
trackPreloadErrors();

// the fonts only change how text looks, so a stylesheet that fails to load
// leaves the fallbacks rather than a blank page
try {
  if (environment.FONT_SOURCE === 'google') {
    await import('@/styles/fonts.google.css');
  } else {
    await import('@/styles/fonts.local.css');
  }
} catch (error) {
  captureError(error);
}

const rootElement = document.querySelector('#root');

if (rootElement === null) {
  throw new Error(
    'Root element #root not found. Verify index.html contains <div id="root">.',
  );
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// import axe last, so we don't get false positives before the app renders
if (import.meta.env.DEV) {
  const axeDelayMs = 1_000;
  const { default: axe } = await import('@axe-core/react');
  const { default: react } = await import('react');
  const { default: reactDom } = await import('react-dom');
  await axe(react, reactDom, axeDelayMs);
}
