import type { components } from '@delvemoar/api-types';
import { HttpStatus } from '@goodnight-dev/http';
import type { DefaultBodyType, JsonBodyType } from 'msw';
import { HttpResponse } from 'msw';

import { environment } from '@/config/environment';

type ErrorResponse = components['schemas']['ErrorResponse'];

// the API's error envelope, as the app's ApiError reads it
export function apiError(body: ErrorResponse): HttpResponse<JsonBodyType> {
  return HttpResponse.json(body, { status: body.status });
}

// a path on the API the app talks to
export function apiUrl(path: string): string {
  return `${environment.API_URL}${path}`;
}

export function noContent(): HttpResponse<DefaultBodyType> {
  return new HttpResponse(null, { status: HttpStatus.NO_CONTENT });
}
