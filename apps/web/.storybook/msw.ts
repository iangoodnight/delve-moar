import type { Preview } from '@storybook/react-vite';
import { HttpResponse } from 'msw';
import { setupWorker } from 'msw/browser';
import { HttpNetworkFrame } from 'msw/experimental';

import { environment } from '@/config/environment';

import { storyParameters } from './parameters';

// a request a story makes on mount reaches the worker a moment after render
const REQUEST_SETTLE_MS = 50;

const apiOrigin = new URL(environment.API_URL).origin;
// shared with the session addon, which answers /v1/auth/me for a signed-in story
export const worker = setupWorker();
const unmocked: string[] = [];

export const mswAddon = {
  afterEach: async ({ viewMode }) => {
    if (viewMode !== 'story') return;
    await new Promise<void>((resolve) => {
      setTimeout(resolve, REQUEST_SETTLE_MS);
    });
    if (unmocked.length > 0) {
      throw new Error(
        `Unmocked API requests: ${unmocked.join(', ')}. Give the story a handler in parameters.msw.handlers.`,
      );
    }
  },
  beforeAll: async () => {
    await worker.start({
      // an API request with no handler gets a network error, so it never
      // reaches a real API, and fails its story in afterEach. other requests
      // pass through
      onUnhandledFrame: ({ defaults, frame }) => {
        if (!(frame instanceof HttpNetworkFrame)) return;
        const { request } = frame.data;
        if (new URL(request.url).origin !== apiOrigin) return;
        defaults.error();
        unmocked.push(`${request.method} ${request.url}`);
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- msw answers the request with a thrown Response
        throw HttpResponse.error();
      },
      quiet: true,
      serviceWorker: {
        url: `${import.meta.env.BASE_URL}mockServiceWorker.js`,
      },
    });
  },
  beforeEach: ({ parameters }) => {
    const { handlers = [] } = storyParameters(parameters).msw ?? {};
    unmocked.length = 0;
    worker.use(
      ...(Array.isArray(handlers) ? handlers : Object.values(handlers).flat()),
    );
    return () => {
      worker.resetHandlers();
    };
  },
} satisfies Preview;
