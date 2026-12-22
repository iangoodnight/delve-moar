import { defineMain } from '@storybook/react-vite/node';
import { msw } from 'msw/vite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import remarkGfm from 'remark-gfm';
import { mergeConfig } from 'vite';

export default defineMain({
  addons: [
    {
      name: getAbsolutePath('@storybook/addon-docs'),
      options: {
        mdxPluginOptions: {
          mdxCompileOptions: {
            remarkPlugins: [remarkGfm],
          },
        },
      },
    },
    getAbsolutePath('@storybook/addon-a11y'),
    getAbsolutePath('@storybook/addon-vitest'),
  ],
  core: {
    disableTelemetry: true,
  },
  // stories run on .env.example's values. they win over a local .env or a
  // shell variable of the same name, so every checkout and CI see the same
  env: readExampleEnvironment(),
  framework: {
    name: getAbsolutePath('@storybook/react-vite'),
    options: {},
  },
  stories: ['../src/**/*.mdx', '../src/**/*.stories.@(js|jsx|ts|tsx)'],
  storySorts: [
    {
      order: [
        'Design System',
        ['Typography', ['Overview'], 'Forms', ['Overview']],
      ],
    },
  ],
  // serves mockServiceWorker.js in dev and adds it to the static build; the
  // app's own build never gets it
  viteFinal: (config) =>
    mergeConfig(config, { plugins: [msw({ mode: 'worker-only' })] }),
});

function getAbsolutePath(value: string): string {
  return path.dirname(
    fileURLToPath(import.meta.resolve(`${value}/package.json`)),
  );
}

function readExampleEnvironment(): Record<string, string> {
  const example = parseEnv(
    readFileSync(new URL('../.env.example', import.meta.url), 'utf8'),
  );
  return Object.fromEntries(
    Object.entries(example).map(([key, value = '']) => [key, value]),
  );
}
