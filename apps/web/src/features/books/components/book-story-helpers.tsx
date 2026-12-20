import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';

import { apiClient } from '@/lib/api-client';

// not built on apiClient: a MockAdapter takes over the client it wraps, and
// story files load in any order. a meta's mockBooksApi routes it here
export const booksApiMock = new MockAdapter(axios.create());

export function mockBooksApi(): () => void {
  booksApiMock.reset();
  apiClient.defaults.adapter = booksApiMock.adapter();
  return () => {
    booksApiMock.reset();
  };
}
