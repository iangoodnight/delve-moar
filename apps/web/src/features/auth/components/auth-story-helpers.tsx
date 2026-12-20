import axios from 'axios';
import MockAdapter from 'axios-mock-adapter';

import { apiClient } from '@/lib/api-client';

// not built on apiClient: a MockAdapter takes over the client it wraps, and
// story files load in any order. each auth meta's resetAuthStory routes it here
export const authMock = new MockAdapter(axios.create());

// A reply that never settles, used to park a mutation in its pending state so
// the submitting/loading styling stays on screen.
export function pendingForever(): Promise<never> {
  return new Promise(() => undefined);
}

// story files share module state: point apiClient at this mock
export function resetAuthStory(): () => void {
  authMock.reset();
  apiClient.defaults.adapter = authMock.adapter();
  return () => {
    authMock.reset();
  };
}
