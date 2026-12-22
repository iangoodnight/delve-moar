import { HttpStatus } from '@goodnight-dev/http';
import type * as Sentry from '@sentry/node';
import type { Breadcrumb, NodeOptions } from '@sentry/node';
import { afterEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({
  captureException: vi.fn<typeof Sentry.captureException>(),
  init: vi.fn<typeof Sentry.init>(),
  loaded: vi.fn<() => void>(),
  onUnhandledRejectionIntegration: vi.fn<
    typeof Sentry.onUnhandledRejectionIntegration
  >((options) => ({ name: 'OnUnhandledRejection', options })),
}));

vi.mock(import('@sentry/node'), () => {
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

// fresh module state per test; `api` from the same graph as the seam, so
// instanceof holds
async function load() {
  vi.resetModules();
  const monitoring = await import('./monitoring.js');
  const api = await import('./api.js');
  return { api, monitoring };
}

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
    const { monitoring } = await load();
    await expect(monitoring.tryInitMonitoring({})).resolves.toBe(false);

    expect(sdk.loaded).not.toHaveBeenCalled();
    expect(sdk.init).not.toHaveBeenCalled();
  });

  it('treats a blank DSN as unset', async () => {
    const { monitoring } = await load();
    await expect(
      monitoring.tryInitMonitoring({ SENTRY_DSN: '  ' }),
    ).resolves.toBe(false);

    expect(sdk.init).not.toHaveBeenCalled();
  });

  it('captures nothing', async () => {
    const { monitoring } = await load();
    monitoring.captureError(new Error('boom'), 'get_monster');

    expect(sdk.captureException).not.toHaveBeenCalled();
  });
});

describe('monitoring with a DSN', () => {
  it('starts the SDK once, tagged with the environment', async () => {
    const { monitoring } = await load();
    await expect(monitoring.tryInitMonitoring(environment)).resolves.toBe(true);
    await expect(monitoring.tryInitMonitoring(environment)).resolves.toBe(true);

    expect(sdk.loaded).toHaveBeenCalledTimes(1);
    expect(sdk.init).toHaveBeenCalledTimes(1);
    expect(initOptions()).toMatchObject({
      dsn: environment.SENTRY_DSN,
      environment: 'production',
    });
  });

  it('leaves the environment to the SDK default when unset', async () => {
    const { monitoring } = await load();
    await monitoring.tryInitMonitoring({ SENTRY_DSN: environment.SENTRY_DSN });

    expect(initOptions()).not.toHaveProperty('environment');
  });

  it('turns off every kind of request and caller data', async () => {
    const { monitoring } = await load();
    await monitoring.tryInitMonitoring(environment);

    const options = initOptions();
    expect(options.dataCollection).toStrictEqual({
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
    const { monitoring } = await load();
    await monitoring.tryInitMonitoring(environment);

    expect(sdk.onUnhandledRejectionIntegration).toHaveBeenCalledWith({
      mode: 'strict',
    });
    expect(initOptions().integrations).toContainEqual({
      name: 'OnUnhandledRejection',
      options: { mode: 'strict' },
    });
  });

  it('drops outgoing HTTP breadcrumbs and keeps the rest', async () => {
    const { monitoring } = await load();
    await monitoring.tryInitMonitoring(environment);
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
    const { api, monitoring } = await load();
    await monitoring.tryInitMonitoring(environment);
    const error = new api.ApiError('API 503: Service Unavailable', {
      status: HttpStatus.SERVICE_UNAVAILABLE,
    });

    monitoring.captureError(error, 'get_monster');

    expect(sdk.captureException).toHaveBeenCalledWith(error, {
      tags: { tool: 'get_monster' },
    });
  });

  it('reports an error outside a tool without a tag', async () => {
    const { monitoring } = await load();
    await monitoring.tryInitMonitoring(environment);
    const error = new Error('boom');

    monitoring.captureError(error);

    expect(sdk.captureException).toHaveBeenCalledWith(error, undefined);
  });

  it("skips the caller's own mistakes", async () => {
    const { api, monitoring } = await load();
    await monitoring.tryInitMonitoring(environment);

    for (const status of [
      HttpStatus.BAD_REQUEST,
      HttpStatus.NOT_FOUND,
      HttpStatus.UNPROCESSABLE_CONTENT,
    ]) {
      monitoring.captureError(
        new api.ApiError(`API ${String(status)}`, { status }),
        'get_monster',
      );
    }

    expect(sdk.captureException).not.toHaveBeenCalled();
  });
});
