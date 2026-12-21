import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig, mergeConfig } from 'vitest/config';

import viteConfig from './vite.config.ts';

// kept apart from vite.config.ts, so the app's dev server and build never load
// the test tooling
export default mergeConfig(
  viteConfig,
  defineConfig({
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
      projects: [
        {
          extends: true,
          test: {
            // default VITE_APP_API_URL so modules that resolve env.ts at import
            // time (e.g. lib/api-client.ts) have a valid URL during tests.
            env: {
              VITE_APP_API_URL: 'http://localhost:8000',
              VITE_APP_FONT_SOURCE: 'local',
            },
            environment: 'jsdom',
            globals: true,
            name: 'unit',
            setupFiles: ['./src/testing/setup.ts'],
          },
        },
        {
          extends: true,
          // each story is a test: it has to render, and its play function to
          // pass. the env values and msw's worker come from .storybook/main.ts
          plugins: [storybookTest()],
          test: {
            browser: {
              enabled: true,
              headless: true,
              instances: [{ browser: 'chromium' }],
              provider: playwright(),
            },
            name: 'storybook',
          },
        },
      ],
    },
  }),
);
