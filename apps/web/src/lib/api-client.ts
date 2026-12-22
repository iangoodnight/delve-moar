import type { components } from '@delvemoar/api-types';
import type {
  AxiosError,
  AxiosRequestConfig,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios';
import axios, { AxiosHeaders } from 'axios';

import { environment } from '@/config/environment';

type ErrorResponse = components['schemas']['ErrorResponse'];
type HTTPValidationError = components['schemas']['HTTPValidationError'];

export class ApiError extends Error {
  readonly developerMessage: string;
  readonly envelope: ErrorResponse | HTTPValidationError | null;
  readonly errorCode: string;
  readonly moreInfo: string;
  readonly status: number;
  readonly userMessage: string;

  constructor(
    init: {
      developerMessage: string;
      envelope: ErrorResponse | HTTPValidationError | null;
      errorCode: string;
      moreInfo: string;
      status: number;
      userMessage: string;
    },
    options?: ErrorOptions,
  ) {
    super(init.userMessage || init.developerMessage, options);
    this.name = 'ApiError';
    this.status = init.status;
    this.errorCode = init.errorCode;
    this.developerMessage = init.developerMessage;
    this.userMessage = init.userMessage;
    this.moreInfo = init.moreInfo;
    this.envelope = init.envelope;
  }
}

const FALLBACK_ERROR_MESSAGE = 'Something went wrong. Please try again.';

// A human-facing message for any thrown error. ApiError already carries a
// user-facing message from the API; everything else falls back to a generic.
export function getApiErrorMessage(error: unknown): string {
  return error instanceof ApiError && error.userMessage !== ''
    ? error.userMessage
    : FALLBACK_ERROR_MESSAGE;
}

// Error codes that forms surface inline, so the global error toast skips them
// to avoid showing the same problem twice. Most bind to a field; a 412 is the
// edit conflict a form that sent If-Match explains in place.
export const INLINE_ERROR_CODES = new Set([
  'EMAIL_TAKEN',
  'EMAIL_UNCHANGED',
  'INVALID_PASSWORD',
  'PRECONDITION_FAILED',
  'USERNAME_TAKEN',
  'validation_error',
]);

function isErrorResponse(body: unknown): body is ErrorResponse {
  if (typeof body !== 'object' || body === null) return false;
  const candidate = body as Record<string, unknown>;
  return (
    typeof candidate['status'] === 'number' &&
    typeof candidate['developerMessage'] === 'string' &&
    typeof candidate['userMessage'] === 'string' &&
    typeof candidate['errorCode'] === 'string' &&
    typeof candidate['moreInfo'] === 'string'
  );
}

function isHTTPValidationError(body: unknown): body is HTTPValidationError {
  if (typeof body !== 'object' || body === null) return false;
  const candidate = body as Record<string, unknown>;
  return Array.isArray(candidate['detail']);
}

function toApiError(error: AxiosError): ApiError {
  const status = error.response?.status ?? 0;
  const body: unknown = error.response?.data;

  if (isErrorResponse(body)) {
    return new ApiError({
      developerMessage: body.developerMessage,
      envelope: body,
      errorCode: body.errorCode,
      moreInfo: body.moreInfo,
      status: body.status,
      userMessage: body.userMessage,
    });
  }

  if (isHTTPValidationError(body)) {
    const detail = body.detail ?? [];
    const developerMessage =
      detail.length > 0
        ? detail.map((v) => `${v.loc.join('.')}: ${v.msg}`).join('; ')
        : 'Request validation failed';
    return new ApiError({
      developerMessage,
      envelope: body,
      errorCode: 'validation_error',
      moreInfo: '',
      status,
      userMessage: 'The request was invalid.',
    });
  }

  return new ApiError({
    developerMessage: error.message,
    envelope: null,
    errorCode: 'unknown_error',
    moreInfo: '',
    status,
    userMessage: 'Something went wrong. Please try again.',
  });
}

// Auth uses cookie sessions with double-submit CSRF: the API sets a
// readable `dm_csrf` cookie whose value the SPA echoes in this header on
// state-changing requests (see apps/api/app/auth/csrf.py).
const CSRF_COOKIE_NAME = 'dm_csrf';
const CSRF_HEADER_NAME = 'X-CSRF-Token';
const MUTATING_METHODS = new Set(['delete', 'patch', 'post', 'put']);

function onRequest(config: InternalAxiosRequestConfig) {
  config.headers.Accept = 'application/json';
  // Echo the CSRF cookie on mutating requests. Missing cookie -> no header,
  // which the API rejects with 403 on the endpoints that require it.
  const method = config.method?.toLowerCase();
  if (method !== undefined && MUTATING_METHODS.has(method)) {
    const csrfToken = readCookie(CSRF_COOKIE_NAME);
    if (csrfToken !== null) {
      config.headers[CSRF_HEADER_NAME] = csrfToken;
    }
  }
  return config;
}

function readCookie(name: string): string | null {
  const prefix = `${name}=`;
  const cookies = document.cookie ? document.cookie.split('; ') : [];
  for (const cookie of cookies) {
    if (cookie.startsWith(prefix)) {
      return decodeURIComponent(cookie.slice(prefix.length));
    }
  }
  return null;
}

export const apiClient = axios.create({
  baseURL: environment.API_URL,
  headers: { 'Content-Type': 'application/json' },
  // Send and receive the session/CSRF cookies on cross-origin API calls.
  withCredentials: true,
});

// a response body with the ETag it came with, for a later If-Match
export interface WithEtag<T> {
  readonly body: T;
  readonly etag: string | undefined;
}

function readEtag({ headers }: AxiosResponse): string | undefined {
  // axios hands back AxiosHeaders, whose get() ignores the name's case
  const etag =
    headers instanceof AxiosHeaders ? headers.get('etag') : headers['etag'];
  return typeof etag === 'string' ? etag : undefined;
}

apiClient.interceptors.request.use(onRequest);
apiClient.interceptors.response.use(
  // axios.d.ts augments AxiosInstance.get<T> etc. to return Promise<T>: the
  // unwrapped body, or { body, etag } for a withEtag request. The T contract
  // is established at call sites.
  (response) =>
    /* eslint-disable-next-line @typescript-eslint/no-unsafe-return -- axios
       types response.data as any; each call site's T gives it its type */
    response.config.withEtag === true
      ? { body: response.data as unknown, etag: readEtag(response) }
      : response.data,
  // axios runs this inside its promise chain, so a throw rejects the request
  (error: unknown) => {
    if (axios.isAxiosError(error)) {
      throw toApiError(error);
    }
    throw new ApiError({
      // JSON, not String(), so a thrown object shows its fields rather than
      // [object Object]; wrapped, so undefined still comes out as text
      developerMessage:
        error instanceof Error
          ? error.message
          : JSON.stringify({ thrown: error }),
      envelope: null,
      errorCode: 'unknown_error',
      moreInfo: '',
      status: 0,
      userMessage: 'Something went wrong. Please try again.',
    });
  },
);

// for a resource the caller will write back conditionally: send the returned
// etag as If-Match so the write fails (412) if someone changed it meanwhile
export async function requestWithEtag<T>(
  config: AxiosRequestConfig,
): Promise<WithEtag<T>> {
  return await apiClient.request<WithEtag<T>>({ ...config, withEtag: true });
}
