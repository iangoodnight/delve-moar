import type { components } from '@delvemoar/api-types';
import { HttpStatus } from '@goodnight-dev/http';
import { HttpResponse } from 'msw';

import { environment } from '@/config/environment';

type ErrorResponse = components['schemas']['ErrorResponse'];

// the API's error envelope, as the app's ApiError reads it
export function apiError(body: ErrorResponse) {
  return HttpResponse.json(body, { status: body.status });
}

// a path on the API the app talks to
export function apiUrl(path: string) {
  return `${environment.API_URL}${path}`;
}

export function noContent() {
  return new HttpResponse(null, { status: HttpStatus.NO_CONTENT });
}
