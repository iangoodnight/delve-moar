import type { HttpHandler } from 'msw';
import { http, HttpResponse } from 'msw';

import type { User } from '@/lib/auth';

import { apiUrl } from './api';

// the session a signed-in story reads from /v1/auth/me
export function currentUser(user: User): HttpHandler {
  return http.get(apiUrl('/v1/auth/me'), () => HttpResponse.json(user));
}
