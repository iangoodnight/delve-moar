import type { HttpHandler } from 'msw';
import { http, HttpResponse } from 'msw';

import type { BookSummary } from '@/features/books/api';
import { demoPage } from '@/testing/fixtures/page';

import { apiUrl } from './api';

// GET /v1/books, owned or shared: one page holding these books
export function bookList(books: readonly BookSummary[]): HttpHandler {
  return http.get(apiUrl('/v1/books'), () =>
    HttpResponse.json(demoPage(books)),
  );
}
