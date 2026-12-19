import babel from '@rolldown/plugin-babel';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Upload source maps to Sentry only when an auth token is present (production
// builds on Vercel). Local and CI builds skip it, so they never fail on a
// missing token, and source maps are only emitted when they will be uploaded
// and deleted by the plugin (never served).
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN;
const sentryPlugins = sentryAuthToken
  ? [
      sentryVitePlugin({
        authToken: sentryAuthToken,
        org: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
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
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  server: {
    // usePolling lets Vite's watcher see edits across a Docker bind mount
    // (macOS doesn't forward native FS events). Inert unless the compose web
    // service sets VITE_USE_POLLING, so local dev and CI are untouched.
    ...(process.env.VITE_USE_POLLING === 'true'
      ? { watch: { usePolling: true } }
      : {}),
  },

  test: {
    coverage: {
      exclude: [
        'node_modules/',
        // these are mostly wrappers around radix components, no testable logic
        'src/components/ui/typography/*.tsx',
        'src/testing/',
        '**/*.d.ts',
        '**/*.config.*',
        '**/index.ts',
      ],
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
    },
    // default VITE_APP_API_URL so modules that resolve env.ts at import time
    // e.g. lib/api-client.ts) have a valid URL during tests.
    env: {
      VITE_APP_API_URL: 'http://localhost:8000',
      VITE_APP_FONT_SOURCE: 'local',
    },
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/testing/setup.ts'],
  },
});
