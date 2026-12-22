import { HttpStatus } from '@goodnight-dev/http';
import { act, renderHook, waitFor } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient } from '@/lib/api-client';
import { USER_QUERY_KEY } from '@/lib/auth';
import { TestAuthProviders } from '@/testing/auth-providers';
import { createTestQueryClient } from '@/testing/setup';

import {
  EDITION_STORAGE_KEY,
  getPreferredEdition,
  usePreferredEdition,
  useRememberEdition,
} from '../use-preferred-edition';

const mock = new MockAdapter(apiClient);

const USER = {
  createdAt: '2026-01-01T00:00:00Z',
  email: 'mara@example.com',
  emailVerified: true,
  id: '11111111-1111-1111-1111-111111111111',
  preferences: { preferredEdition: null },
  username: 'mara',
};

function signIn(preferredEdition: '2014' | '2024' | null) {
  document.cookie = 'dm_csrf=token';
  mock
    .onGet('/v1/auth/me')
    .reply(HttpStatus.OK, { ...USER, preferences: { preferredEdition } });
}

function useBoth() {
  return { edition: usePreferredEdition(), remember: useRememberEdition() };
}

function wrapper({ children }: { readonly children: ReactNode }) {
  return <TestAuthProviders>{children}</TestAuthProviders>;
}

afterEach(() => {
  mock.reset();
  localStorage.clear();
  document.cookie = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
});

describe('usePreferredEdition', () => {
  it('falls back to the API default for a fresh anonymous visitor', () => {
    const { result } = renderHook(() => usePreferredEdition(), { wrapper });
    expect(result.current).toBe('2014');
  });

  it('uses the edition this browser remembered', () => {
    localStorage.setItem(EDITION_STORAGE_KEY, JSON.stringify('2024'));
    const { result } = renderHook(() => usePreferredEdition(), { wrapper });
    expect(result.current).toBe('2024');
  });

  it('ignores a stored value that is not an edition', () => {
    localStorage.setItem(EDITION_STORAGE_KEY, JSON.stringify('1e'));
    const { result } = renderHook(() => usePreferredEdition(), { wrapper });
    expect(result.current).toBe('2014');
  });

  it("prefers the signed-in account's choice over this browser's", async () => {
    localStorage.setItem(EDITION_STORAGE_KEY, JSON.stringify('2014'));
    signIn('2024');
    const { result } = renderHook(() => usePreferredEdition(), { wrapper });
    await waitFor(() => {
      expect(result.current).toBe('2024');
    });
  });
});

describe('useRememberEdition', () => {
  it('remembers an anonymous choice in this browser', () => {
    const { result } = renderHook(() => useBoth(), { wrapper });
    act(() => {
      result.current.remember('2024');
    });
    expect(result.current.edition).toBe('2024');
    expect(localStorage.getItem(EDITION_STORAGE_KEY)).toBe('"2024"');
  });

  it('saves a signed-in choice on the account, not in the browser', async () => {
    signIn(null);
    mock
      .onPatch('/v1/account/preferences')
      .reply(HttpStatus.OK, { preferredEdition: '2024' });
    const { result } = renderHook(() => useBoth(), { wrapper });
    await waitFor(() => {
      expect(mock.history.get).toHaveLength(1);
    });

    act(() => {
      result.current.remember('2024');
    });

    await waitFor(() => {
      expect(result.current.edition).toBe('2024');
    });
    expect(JSON.parse(mock.history.patch[0]?.data as string)).toStrictEqual({
      preferredEdition: '2024',
    });
    expect(localStorage.getItem(EDITION_STORAGE_KEY)).toBeNull();
  });

  it('skips the request when the account already has that edition', async () => {
    signIn('2024');
    const { result } = renderHook(() => useBoth(), { wrapper });
    await waitFor(() => {
      expect(result.current.edition).toBe('2024');
    });
    act(() => {
      result.current.remember('2024');
    });
    expect(mock.history.patch).toHaveLength(0);
  });
});

describe('getPreferredEdition', () => {
  it('reads the cached account first, then this browser', () => {
    const queryClient = createTestQueryClient();
    expect(getPreferredEdition(queryClient)).toBe('2014');

    localStorage.setItem(EDITION_STORAGE_KEY, JSON.stringify('2024'));
    expect(getPreferredEdition(queryClient)).toBe('2024');

    queryClient.setQueryData(USER_QUERY_KEY, {
      ...USER,
      preferences: { preferredEdition: '2014' },
    });
    expect(getPreferredEdition(queryClient)).toBe('2014');
  });
});
