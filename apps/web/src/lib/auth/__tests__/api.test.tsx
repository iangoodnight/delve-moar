import { HttpStatus } from '@goodnight-dev/http';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient } from '@/lib/api-client';

import type { User } from '../api';
import {
  useDeleteAccount,
  useLogin,
  useLogout,
  USER_QUERY_KEY,
  useRequestPasswordReset,
  useResetPassword,
  useSignup,
  useUpdatePreferences,
  useVerifyEmail,
} from '../api';

const mock = new MockAdapter(apiClient);

const USER: User = {
  createdAt: '2026-01-01T00:00:00Z',
  email: 'mara@example.com',
  emailVerified: false,
  id: '11111111-1111-1111-1111-111111111111',
  preferences: { preferredEdition: null },
  username: 'mara',
};

// what one account cached, which no other account may see
const ACCOUNT_DATA_KEY = ['campaigns', 'detail', 'a-campaign'] as const;

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      mutations: { retry: false },
      queries: { retry: false },
    },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return { queryClient, Wrapper };
}

describe('lib/auth api hooks', () => {
  afterEach(() => {
    mock.reset();
  });

  it('useLogin posts the identifier/password and caches the user', async () => {
    mock.onPost('/v1/auth/login').reply(HttpStatus.OK, USER);
    const { queryClient, Wrapper } = createWrapper();
    const { result } = renderHook(() => useLogin(), { wrapper: Wrapper });

    result.current.mutate({ identifier: 'mara', password: 'correct horse' });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(queryClient.getQueryData(USER_QUERY_KEY)).toEqual(USER);
    expect(JSON.parse(mock.history.post[0]?.data as string)).toEqual({
      identifier: 'mara',
      password: 'correct horse',
    });
  });

  it('useSignup posts the account and caches the new user', async () => {
    mock.onPost('/v1/auth/signup').reply(HttpStatus.CREATED, USER);
    const { queryClient, Wrapper } = createWrapper();
    const { result } = renderHook(() => useSignup(), { wrapper: Wrapper });

    result.current.mutate({
      email: 'mara@example.com',
      password: 'correct horse',
      username: 'mara',
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(queryClient.getQueryData(USER_QUERY_KEY)).toEqual(USER);
  });

  it('useLogout posts logout and drops the cached user', async () => {
    mock.onPost('/v1/auth/logout').reply(HttpStatus.NO_CONTENT);
    const { queryClient, Wrapper } = createWrapper();
    queryClient.setQueryData(USER_QUERY_KEY, USER);
    const { result } = renderHook(() => useLogout(), { wrapper: Wrapper });

    result.current.mutate();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(queryClient.getQueryData(USER_QUERY_KEY)).toBeNull();
  });

  it('useVerifyEmail posts the token', async () => {
    mock.onPost('/v1/auth/verify-email').reply(HttpStatus.NO_CONTENT);
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useVerifyEmail(), { wrapper: Wrapper });

    result.current.mutate({ token: 'verify-token' });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(JSON.parse(mock.history.post[0]?.data as string)).toEqual({
      token: 'verify-token',
    });
  });

  it('useRequestPasswordReset posts the identifier and returns the message', async () => {
    mock.onPost('/v1/auth/password-reset').reply(HttpStatus.ACCEPTED, {
      message: 'If that account exists, a reset link is on its way.',
    });
    const { Wrapper } = createWrapper();
    const { result } = renderHook(() => useRequestPasswordReset(), {
      wrapper: Wrapper,
    });

    result.current.mutate({ identifier: 'mara@example.com' });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data?.message).toContain('reset link');
  });

  it('useResetPassword posts the token/password and clears the cached user', async () => {
    mock.onPost('/v1/auth/password-reset/confirm').reply(HttpStatus.NO_CONTENT);
    const { queryClient, Wrapper } = createWrapper();
    queryClient.setQueryData(USER_QUERY_KEY, USER);
    const { result } = renderHook(() => useResetPassword(), {
      wrapper: Wrapper,
    });

    result.current.mutate({ password: 'new password', token: 'reset-token' });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(queryClient.getQueryData(USER_QUERY_KEY)).toBeNull();
  });
});

function cachedKeys(queryClient: QueryClient) {
  return queryClient
    .getQueryCache()
    .getAll()
    .map(({ queryKey }) => queryKey);
}

describe('a change of account', () => {
  afterEach(() => {
    mock.reset();
  });

  it('signing in drops what an earlier account cached', async () => {
    mock.onPost('/v1/auth/login').reply(HttpStatus.OK, USER);
    const { queryClient, Wrapper } = createWrapper();
    queryClient.setQueryData(ACCOUNT_DATA_KEY, { role: 'owner' });
    const { result } = renderHook(() => useLogin(), { wrapper: Wrapper });

    result.current.mutate({ identifier: 'mara', password: 'correct horse' });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(cachedKeys(queryClient)).toEqual([USER_QUERY_KEY]);
    expect(queryClient.getQueryData(USER_QUERY_KEY)).toEqual(USER);
  });

  it('signing up drops what an earlier account cached', async () => {
    mock.onPost('/v1/auth/signup').reply(HttpStatus.CREATED, USER);
    const { queryClient, Wrapper } = createWrapper();
    queryClient.setQueryData(ACCOUNT_DATA_KEY, { role: 'owner' });
    const { result } = renderHook(() => useSignup(), { wrapper: Wrapper });

    result.current.mutate({
      email: 'mara@example.com',
      password: 'correct horse',
      username: 'mara',
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(cachedKeys(queryClient)).toEqual([USER_QUERY_KEY]);
  });

  // the identity query stays, holding null: removing it would make the
  // header refetch /me while the cookies are still being cleared
  it('signing out drops what the account cached, keeping the identity', async () => {
    mock.onPost('/v1/auth/logout').reply(HttpStatus.NO_CONTENT);
    const { queryClient, Wrapper } = createWrapper();
    queryClient.setQueryData(USER_QUERY_KEY, USER);
    queryClient.setQueryData(ACCOUNT_DATA_KEY, { role: 'owner' });
    const { result } = renderHook(() => useLogout(), { wrapper: Wrapper });

    result.current.mutate();

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(cachedKeys(queryClient)).toEqual([USER_QUERY_KEY]);
    expect(queryClient.getQueryData(USER_QUERY_KEY)).toBeNull();
  });

  it('a password reset drops what the account cached', async () => {
    mock.onPost('/v1/auth/password-reset/confirm').reply(HttpStatus.NO_CONTENT);
    const { queryClient, Wrapper } = createWrapper();
    queryClient.setQueryData(USER_QUERY_KEY, USER);
    queryClient.setQueryData(ACCOUNT_DATA_KEY, { role: 'owner' });
    const { result } = renderHook(() => useResetPassword(), {
      wrapper: Wrapper,
    });

    result.current.mutate({ password: 'new password', token: 'reset-token' });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(cachedKeys(queryClient)).toEqual([USER_QUERY_KEY]);
  });

  it('deleting the account drops what it cached', async () => {
    mock.onDelete('/v1/account').reply(HttpStatus.NO_CONTENT);
    const { queryClient, Wrapper } = createWrapper();
    queryClient.setQueryData(USER_QUERY_KEY, USER);
    queryClient.setQueryData(ACCOUNT_DATA_KEY, { role: 'owner' });
    const { result } = renderHook(() => useDeleteAccount(), {
      wrapper: Wrapper,
    });

    result.current.mutate({ password: 'correct horse' });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(cachedKeys(queryClient)).toEqual([USER_QUERY_KEY]);
  });
});

describe('useUpdatePreferences', () => {
  afterEach(() => {
    mock.reset();
  });

  it('switches the cached user right away and keeps the saved result', async () => {
    mock
      .onPatch('/v1/account/preferences')
      .reply(HttpStatus.OK, { preferredEdition: '2024' });
    const { queryClient, Wrapper } = createWrapper();
    queryClient.setQueryData(USER_QUERY_KEY, USER);
    const { result } = renderHook(() => useUpdatePreferences(), {
      wrapper: Wrapper,
    });

    result.current.mutate({ preferredEdition: '2024' });

    await waitFor(() => {
      expect(
        queryClient.getQueryData<User>(USER_QUERY_KEY)?.preferences
          .preferredEdition,
      ).toBe('2024');
    });
    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(JSON.parse(mock.history.patch[0]?.data as string)).toEqual({
      preferredEdition: '2024',
    });
    expect(mock.history.patch[0]?.headers?.['Content-Type']).toBe(
      'application/merge-patch+json',
    );
  });

  it('rolls the cached user back when the save fails', async () => {
    mock
      .onPatch('/v1/account/preferences')
      .reply(HttpStatus.INTERNAL_SERVER_ERROR);
    const { queryClient, Wrapper } = createWrapper();
    queryClient.setQueryData(USER_QUERY_KEY, USER);
    const { result } = renderHook(() => useUpdatePreferences(), {
      wrapper: Wrapper,
    });

    result.current.mutate({ preferredEdition: '2024' });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(
      queryClient.getQueryData<User>(USER_QUERY_KEY)?.preferences
        .preferredEdition,
    ).toBeNull();
  });
});
