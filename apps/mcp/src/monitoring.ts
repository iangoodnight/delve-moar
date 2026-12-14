import type * as SentrySdk from '@sentry/node';

import { ApiError } from './api.js';

// the caller's own mistake (unknown slug, bad filter), not a server failure
const CALLER_ERROR_STATUSES = new Set([400, 404, 422]);

let sentry: typeof SentrySdk | undefined;

function isCallerError(error: unknown): boolean {
  return error instanceof ApiError && CALLER_ERROR_STATUSES.has(error.status);
}

// upstream URLs carry slugs, and a slug is a tool argument
function dropHttpBreadcrumbs(
  breadcrumb: SentrySdk.Breadcrumb,
): SentrySdk.Breadcrumb | null {
  return breadcrumb.category === 'http' ? null : breadcrumb;
}

// without a DSN the SDK is never even loaded, so stdio, self-hosted, and local
// runs send nothing
export async function initMonitoring(
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  if (sentry !== undefined) return true;
  const dsn = env['SENTRY_DSN']?.trim();
  if (!dsn) return false;
  const environment = env['SENTRY_ENVIRONMENT']?.trim();

  const sdk = await import('@sentry/node');
  sdk.init({
    dsn,
    ...(environment ? { environment } : {}),
    // v11 collects all of these by default; the request body holds the tool
    // arguments
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      mcp: { inputs: false, outputs: false },
      stackFrameVariables: false,
    },
    // callers see the same error text with or without a DSN
    enhanceFetchErrorMessages: 'report-only',
    beforeBreadcrumb: dropHttpBreadcrumbs,
    // crash on an unhandled rejection like Node does without a DSN
    integrations: [sdk.onUnhandledRejectionIntegration({ mode: 'strict' })],
  });
  sentry = sdk;
  return true;
}

export function captureError(error: unknown, tool?: string): void {
  if (sentry === undefined || isCallerError(error)) return;
  sentry.captureException(
    error,
    tool === undefined ? undefined : { tags: { tool } },
  );
}
