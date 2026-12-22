import babel from '@rolldown/plugin-babel';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Upload source maps to Sentry only when an auth token is present (production
// builds on Vercel). Local and CI builds skip it, so they never fail on a
// missing token, and source maps are only emitted when they will be uploaded
// and deleted by the plugin (never served).
const sentryAuthToken = process.env['SENTRY_AUTH_TOKEN'];
const sentryOrg = process.env['SENTRY_ORG'];
const sentryProject = process.env['SENTRY_PROJECT'];
const sentryPlugins = sentryAuthToken
  ? [
      sentryVitePlugin({
        authToken: sentryAuthToken,
        ...(sentryOrg && { org: sentryOrg }),
        ...(sentryProject && { project: sentryProject }),
      }),
    ]
  : [];

// https://vite.dev/config/
export default defineConfig({
  build: {
    sourcemap: Boolean(sentryAuthToken),
  },

  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    ...sentryPlugins,
  ],

  resolve: {
    alias: {
      '@': fileURLToPath(new URL('src', import.meta.url)),
    },
  },

  server: {
    // usePolling lets Vite's watcher see edits across a Docker bind mount
    // (macOS doesn't forward native FS events). Inert unless the compose web
    // service sets VITE_USE_POLLING, so local dev and CI are untouched.
    ...(process.env['VITE_USE_POLLING'] === 'true' && {
      watch: { usePolling: true },
    }),
  },
});
