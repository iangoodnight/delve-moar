import { HttpStatus } from '@goodnight-dev/http';
import type * as SentrySdk from '@sentry/node';

import { ApiError } from './api.js';

// the caller's own mistake (unknown slug, bad filter), not a server failure
const CALLER_ERROR_STATUSES = new Set<number>([
  HttpStatus.BAD_REQUEST,
  HttpStatus.NOT_FOUND,
  HttpStatus.UNPROCESSABLE_CONTENT,
]);

// the sdk, once tryInitMonitoring has loaded it; without a dsn it never is
const loaded: { sdk?: typeof SentrySdk } = {};

export function captureError(error: unknown, tool?: string): void {
  if (loaded.sdk === undefined || isCallerError(error)) return;
  loaded.sdk.captureException(
    error,
    tool === undefined ? undefined : { tags: { tool } },
  );
}

// without a DSN the SDK is never even loaded, so stdio, self-hosted, and local
// runs send nothing
export async function tryInitMonitoring(
  variables: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  if (loaded.sdk !== undefined) return true;
  const dsn = variables['SENTRY_DSN']?.trim();
  if (!dsn) return false;
  const environment = variables['SENTRY_ENVIRONMENT']?.trim();

  const sdk = await import('@sentry/node');
  sdk.init({
    dsn,
    ...(environment && { environment }),
    beforeBreadcrumb: dropHttpBreadcrumbs,
    // v11 collects all of these by default; the request body holds the tool
    // arguments
    dataCollection: {
      cookies: false,
      httpBodies: [],
      httpHeaders: false,
      mcp: { inputs: false, outputs: false },
      stackFrameVariables: false,
      urlQueryParams: false,
      userInfo: false,
    },
    // callers see the same error text with or without a DSN
    enhanceFetchErrorMessages: 'report-only',
    // crash on an unhandled rejection like Node does without a DSN
    integrations: [sdk.onUnhandledRejectionIntegration({ mode: 'strict' })],
  });
  loaded.sdk = sdk;
  return true;
}

// upstream URLs carry slugs, and a slug is a tool argument
/* eslint-disable unicorn/no-null -- sentry drops a breadcrumb only when this
   returns null */
function dropHttpBreadcrumbs(
  breadcrumb: SentrySdk.Breadcrumb,
): SentrySdk.Breadcrumb | null {
  return breadcrumb.category === 'http' ? null : breadcrumb;
}
/* eslint-enable unicorn/no-null -- the breadcrumb filter above ends here */

function isCallerError(error: unknown): boolean {
  return error instanceof ApiError && CALLER_ERROR_STATUSES.has(error.status);
}
