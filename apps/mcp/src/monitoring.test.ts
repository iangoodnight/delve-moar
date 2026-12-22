import type { Breadcrumb, NodeOptions } from '@sentry/node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as ApiModule from './api.js';
import type * as MonitoringModule from './monitoring.js';

const sdk = vi.hoisted(() => ({
  captureException: vi.fn(),
  init: vi.fn<(options: NodeOptions) => void>(),
  loaded: vi.fn(),
  onUnhandledRejectionIntegration: vi.fn((options: { mode: string }) => ({
    name: 'OnUnhandledRejection',
    options,
  })),
}));

vi.mock('@sentry/node', () => {
  sdk.loaded();
  return {
    captureException: sdk.captureException,
    init: sdk.init,
    onUnhandledRejectionIntegration: sdk.onUnhandledRejectionIntegration,
  };
});

const environment = {
  SENTRY_DSN: 'https://public@example.test/1',
  SENTRY_ENVIRONMENT: 'production',
};

let monitoring: typeof MonitoringModule;
let ApiError: typeof ApiModule.ApiError;

// fresh module state per test; ApiError from the same graph as the seam, so
// instanceof holds
beforeEach(async () => {
  vi.resetModules();
  monitoring = await import('./monitoring.js');
  ({ ApiError } = await import('./api.js'));
});

afterEach(() => {
  vi.clearAllMocks();
});

function initOptions(): NodeOptions {
  const options = sdk.init.mock.calls[0]?.[0];
  if (options === undefined) throw new Error('Sentry.init was not called');
  return options;
}

describe('monitoring without a DSN', () => {
  it('never loads or starts the SDK', async () => {
    expect(await monitoring.initMonitoring({})).toBe(false);

    expect(sdk.loaded).not.toHaveBeenCalled();
    expect(sdk.init).not.toHaveBeenCalled();
  });

  it('treats a blank DSN as unset', async () => {
    expect(await monitoring.initMonitoring({ SENTRY_DSN: '  ' })).toBe(false);

    expect(sdk.init).not.toHaveBeenCalled();
  });

  it('captures nothing', () => {
    monitoring.captureError(new Error('boom'), 'get_monster');

    expect(sdk.captureException).not.toHaveBeenCalled();
  });
});

describe('monitoring with a DSN', () => {
  it('starts the SDK once, tagged with the environment', async () => {
    expect(await monitoring.initMonitoring(environment)).toBe(true);
    expect(await monitoring.initMonitoring(environment)).toBe(true);

    expect(sdk.loaded).toHaveBeenCalledTimes(1);
    expect(sdk.init).toHaveBeenCalledTimes(1);
    expect(initOptions()).toMatchObject({
      dsn: environment.SENTRY_DSN,
      environment: 'production',
    });
  });

  it('leaves the environment to the SDK default when unset', async () => {
    await monitoring.initMonitoring({ SENTRY_DSN: environment.SENTRY_DSN });

    expect(initOptions()).not.toHaveProperty('environment');
  });

  it('turns off every kind of request and caller data', async () => {
    await monitoring.initMonitoring(environment);

    const options = initOptions();
    expect(options.dataCollection).toEqual({
      cookies: false,
      httpBodies: [],
      httpHeaders: false,
      mcp: { inputs: false, outputs: false },
      stackFrameVariables: false,
      urlQueryParams: false,
      userInfo: false,
    });
    expect(options.tracesSampleRate).toBeUndefined();
    expect(options.enhanceFetchErrorMessages).toBe('report-only');
  });

  it('keeps the crash on an unhandled rejection', async () => {
    await monitoring.initMonitoring(environment);

    expect(sdk.onUnhandledRejectionIntegration).toHaveBeenCalledWith({
      mode: 'strict',
    });
    expect(initOptions().integrations).toContainEqual({
      name: 'OnUnhandledRejection',
      options: { mode: 'strict' },
    });
  });

  it('drops outgoing HTTP breadcrumbs and keeps the rest', async () => {
    await monitoring.initMonitoring(environment);
    const { beforeBreadcrumb } = initOptions();
    const http: Breadcrumb = {
      category: 'http',
      data: { url: 'https://api.delvemoar.com/v1/monsters/goblin' },
    };
    const log: Breadcrumb = { category: 'console', message: 'listening' };

    expect(beforeBreadcrumb?.(http)).toBeNull();
    expect(beforeBreadcrumb?.(log)).toBe(log);
  });

  it('reports a tool failure tagged with the tool', async () => {
    await monitoring.initMonitoring(environment);
    const error = new ApiError(503, 'API 503: Service Unavailable');

    monitoring.captureError(error, 'get_monster');

    expect(sdk.captureException).toHaveBeenCalledWith(error, {
      tags: { tool: 'get_monster' },
    });
  });

  it('reports an error outside a tool without a tag', async () => {
    await monitoring.initMonitoring(environment);
    const error = new Error('boom');

    monitoring.captureError(error);

    expect(sdk.captureException).toHaveBeenCalledWith(error, undefined);
  });

  it("skips the caller's own mistakes", async () => {
    await monitoring.initMonitoring(environment);

    for (const status of [400, 404, 422]) {
      monitoring.captureError(
        new ApiError(status, `API ${String(status)}`),
        'get_monster',
      );
    }

    expect(sdk.captureException).not.toHaveBeenCalled();
  });
});
