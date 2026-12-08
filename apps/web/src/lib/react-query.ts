import type {
  DefaultOptions,
  MutationCacheConfig,
  UseMutationOptions,
} from '@tanstack/react-query';

import {
  ApiError,
  getApiErrorMessage,
  INLINE_ERROR_CODES,
} from '@/lib/api-client';
import { notify } from '@/lib/notifications';

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: {
      // When true, the global error toast is skipped because the caller shows
      // the error itself (e.g. as a page state).
      readonly suppressErrorToast?: boolean;
    };
  }
}

export const queryConfig = {
  queries: {
    refetchOnWindowFocus: false,
    retry: 1, // retry failed requests once
    staleTime: 5 * 60 * 1_000, // five minutes
  },
} satisfies DefaultOptions;

// toast unexpected mutation failures; skip when the mutation opts out or the
// code is a field-bound one a form already renders inline. lives here so the
// stories toast what the app toasts
export const mutationCacheConfig = {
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

export type ApiFnReturnType<
  FnType extends (...args: never[]) => Promise<unknown>,
> = Awaited<ReturnType<FnType>>;

export type QueryConfig<T extends (...args: never[]) => unknown> = Omit<
  ReturnType<T>,
  'queryKey' | 'queryFn'
>;

export type MutationConfig<
  MutationFnType extends (...args: never[]) => Promise<unknown>,
> = UseMutationOptions<
  ApiFnReturnType<MutationFnType>,
  Error,
  Parameters<MutationFnType>[0]
>;
