import type {
  DefaultOptions,
  InfiniteData,
  MutationCacheConfig,
  QueryKey,
  QueryKeyWithDataTag,
  UnusedSkipTokenInfiniteOptions,
  UnusedSkipTokenOptions,
  UseMutationOptions,
} from '@tanstack/react-query';

import { MS_PER_MINUTE } from '@/constants/time';
import {
  ApiError,
  getApiErrorMessage,
  INLINE_ERROR_CODES,
} from '@/lib/api-client';
import { notify } from '@/lib/notifications';

declare module '@tanstack/react-query' {
  interface Register {
    readonly mutationMeta: {
      // When true, the global error toast is skipped because the caller shows
      // the error itself (e.g. as a page state).
      readonly suppressErrorToast?: boolean;
    };
  }
}

const STALE_MINUTES = 5;

export const queryConfig = {
  queries: {
    refetchOnWindowFocus: false,
    retry: 1, // retry failed requests once
    staleTime: STALE_MINUTES * MS_PER_MINUTE,
  },
} satisfies DefaultOptions;

// toast unexpected mutation failures; skip when the mutation opts out or the
// code is a field-bound one a form already renders inline. lives here so the
// stories toast what the app toasts
export const mutationCacheConfig = {
  /* eslint-disable-next-line @typescript-eslint/max-params -- tanstack query
     calls onError with these four arguments, and the fourth says whether to
     toast */
  onError: (error, _variables, _context, mutation) => {
    if (mutation.meta?.suppressErrorToast === true) {
      return;
    }
    if (error instanceof ApiError && INLINE_ERROR_CODES.has(error.errorCode)) {
      return;
    }
    notify.error(getApiErrorMessage(error));
  },
} satisfies MutationCacheConfig;

export type ApiFunctionReturnType<
  FunctionType extends (...args: readonly never[]) => Promise<unknown>,
> = Awaited<ReturnType<FunctionType>>;

// what infiniteQueryOptions() hands back for a query paged by offset:
// tanstack's own options, with the key tagged so the cache reads the pages
// back typed
export type InfiniteQueryOptionsOf<
  TPage,
  TKey extends QueryKey,
> = QueryKeyWithDataTag<TKey, InfiniteData<TPage, number>> &
  UnusedSkipTokenInfiniteOptions<
    TPage,
    Error,
    InfiniteData<TPage, number>,
    TKey,
    number
  >;

export type MutationConfig<
  MutationFunctionType extends (...args: readonly never[]) => Promise<unknown>,
> = UseMutationOptions<
  ApiFunctionReturnType<MutationFunctionType>,
  Error,
  Parameters<MutationFunctionType>[0]
>;

export type QueryConfig<T extends (...args: readonly never[]) => unknown> =
  Omit<ReturnType<T>, 'queryFn' | 'queryKey'>;

// what queryOptions() hands back for a query with a queryFn: tanstack's own
// options, with the key tagged so the cache reads the data back typed
export type QueryOptionsOf<TData, TKey extends QueryKey> = QueryKeyWithDataTag<
  TKey,
  TData
> &
  UnusedSkipTokenOptions<TData, Error, TData, TKey>;
