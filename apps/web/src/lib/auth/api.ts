import type { components } from '@delve-moar/api-types';
import {
  hashKey,
  type QueryClient,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

export type User = components['schemas']['UserResponse'];
export type SignupRequest = components['schemas']['SignupRequest'];
export type LoginRequest = components['schemas']['LoginRequest'];
export type PasswordResetRequest =
  components['schemas']['PasswordResetRequest'];
export type PasswordResetConfirmRequest =
  components['schemas']['PasswordResetConfirmRequest'];
export type VerifyEmailRequest = components['schemas']['VerifyEmailRequest'];
export type MessageResponse = components['schemas']['MessageResponse'];
export type AccountExport = components['schemas']['AccountExport'];
export type AccountDeleteRequest =
  components['schemas']['AccountDeleteRequest'];
export type ChangePasswordRequest =
  components['schemas']['ChangePasswordRequest'];
export type ChangeEmailRequest = components['schemas']['ChangeEmailRequest'];
export type EmailChangeConfirmRequest =
  components['schemas']['EmailChangeConfirmRequest'];
export type AccountPreferences = components['schemas']['AccountPreferences'];
export type AccountPreferencesPatch =
  components['schemas']['AccountPreferencesPatch'];

// Single source of truth for the cached current-user identity. The auth
// context reads this key; the mutations below keep it in sync.
export const USER_QUERY_KEY = ['auth', 'me'] as const;
const USER_QUERY_HASH = hashKey(USER_QUERY_KEY);

// all but the identity belongs to whoever was signed in and stays fresh for
// minutes, so a change of account drops it rather than show it to the next
function dropAccountData(queryClient: QueryClient) {
  queryClient.removeQueries({
    predicate: (query) => query.queryHash !== USER_QUERY_HASH,
  });
}

// The session cookie is HttpOnly, but the API sets a readable dm_csrf cookie
// alongside it. Its presence is our signal that a session may exist.
function hasSessionCookie(): boolean {
  return document.cookie
    .split('; ')
    .some((cookie) => cookie.startsWith('dm_csrf='));
}

// Resolves null (no network) when there is no session cookie, so anonymous
// visitors -- and tests -- never hit /me. Checking the cookie inside the
// queryFn keeps it reactive: it is re-evaluated on every (re)fetch rather
// than frozen at a render, unlike a render-time `enabled` gate.
export function getCurrentUser(): Promise<User | null> {
  if (!hasSessionCookie()) {
    return Promise.resolve(null);
  }
  return apiClient.get<User>('/v1/auth/me');
}

export function getCurrentUserQueryOptions() {
  return queryOptions({
    queryKey: USER_QUERY_KEY,
    queryFn: getCurrentUser,
    // A 401 means "not signed in", not a transient failure worth retrying.
    retry: false,
    // Settle synchronously as signed-out with no cookie, so anonymous loads
    // never flash a loading state and make no request.
    initialData: hasSessionCookie() ? undefined : null,
  });
}

export function signup(data: SignupRequest): Promise<User> {
  return apiClient.post<User>('/v1/auth/signup', data);
}

export function login(data: LoginRequest): Promise<User> {
  return apiClient.post<User>('/v1/auth/login', data);
}

export async function logout(): Promise<void> {
  await apiClient.post('/v1/auth/logout');
}

export async function verifyEmail(data: VerifyEmailRequest): Promise<void> {
  await apiClient.post('/v1/auth/verify-email', data);
}

export async function resendVerification(): Promise<void> {
  await apiClient.post('/v1/auth/resend-verification');
}

export function requestPasswordReset(
  data: PasswordResetRequest,
): Promise<MessageResponse> {
  return apiClient.post<MessageResponse>('/v1/auth/password-reset', data);
}

export async function resetPassword(
  data: PasswordResetConfirmRequest,
): Promise<void> {
  await apiClient.post('/v1/auth/password-reset/confirm', data);
}

export function exportAccount(): Promise<AccountExport> {
  return apiClient.get<AccountExport>('/v1/account/export');
}

export async function deleteAccount(data: AccountDeleteRequest): Promise<void> {
  // axios sends a request body on DELETE via the `data` config; the client's
  // interceptor attaches the CSRF header for the mutating method.
  await apiClient.delete('/v1/account', { data });
}

export async function changePassword(
  data: ChangePasswordRequest,
): Promise<void> {
  await apiClient.put('/v1/account/password', data);
}

export function changeEmail(data: ChangeEmailRequest): Promise<User> {
  return apiClient.put<User>('/v1/account/email', data);
}

// a JSON Merge Patch (RFC 7396): send only what changes; null clears
export function updatePreferences(
  patch: AccountPreferencesPatch,
): Promise<AccountPreferences> {
  return apiClient.patch<AccountPreferences>('/v1/account/preferences', patch, {
    headers: { 'Content-Type': 'application/merge-patch+json' },
  });
}

function withPreferences(
  user: User,
  preferences: AccountPreferencesPatch,
): User {
  return { ...user, preferences: { ...user.preferences, ...preferences } };
}

export async function confirmEmailChange(
  data: EmailChangeConfirmRequest,
): Promise<void> {
  await apiClient.post('/v1/auth/email-change/confirm', data);
}

export function useSignup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: signup,
    onSuccess: (user) => {
      dropAccountData(queryClient);
      queryClient.setQueryData(USER_QUERY_KEY, user);
    },
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: login,
    onSuccess: (user) => {
      dropAccountData(queryClient);
      queryClient.setQueryData(USER_QUERY_KEY, user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSuccess: () => {
      // Session is revoked server-side. Write null straight into the cache so
      // the UI flips to signed-out immediately. removeQueries would instead
      // leave the active observer to refetch /me, which races cookie clearing
      // and can momentarily re-authenticate the header.
      queryClient.setQueryData(USER_QUERY_KEY, null);
      dropAccountData(queryClient);
    },
  });
}

export function useVerifyEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: verifyEmail,
    // The panel renders the result (verifying/verified/invalid) inline, so the
    // global error toast would be redundant.
    meta: { suppressErrorToast: true },
    onSuccess: () => {
      // If a session exists, emailVerified just flipped; refetch /me.
      void queryClient.invalidateQueries({ queryKey: USER_QUERY_KEY });
    },
  });
}

export function useResendVerification() {
  return useMutation({ mutationFn: resendVerification });
}

export function useRequestPasswordReset() {
  return useMutation({ mutationFn: requestPasswordReset });
}

export function useResetPassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: resetPassword,
    onSuccess: () => {
      // Confirming a reset revokes every session; force a fresh sign-in.
      queryClient.setQueryData(USER_QUERY_KEY, null);
      dropAccountData(queryClient);
    },
  });
}

export function useExportAccount() {
  return useMutation({ mutationFn: exportAccount });
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteAccount,
    onSuccess: () => {
      // The account and its content are gone and the server cleared the
      // cookies. Flip the cache to signed-out immediately, mirroring logout.
      queryClient.setQueryData(USER_QUERY_KEY, null);
      dropAccountData(queryClient);
    },
  });
}

export function useChangePassword() {
  return useMutation({ mutationFn: changePassword });
}

export function useChangeEmail() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: changeEmail,
    onSuccess: (user) => {
      // Reflect the newly staged pending email in the cached identity.
      queryClient.setQueryData(USER_QUERY_KEY, user);
    },
  });
}

export function useConfirmEmailChange() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: confirmEmailChange,
    // The confirm panel renders success/failure inline, so suppress the
    // global error toast (mirrors useVerifyEmail).
    meta: { suppressErrorToast: true },
    onSuccess: () => {
      // Email and verification status changed; refetch /me when signed in.
      void queryClient.invalidateQueries({ queryKey: USER_QUERY_KEY });
    },
  });
}

export function useUpdatePreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updatePreferences,
    // optimistic: the edition toggle should switch the moment it is clicked
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: USER_QUERY_KEY });
      const previous = queryClient.getQueryData<User | null>(USER_QUERY_KEY);
      if (previous) {
        queryClient.setQueryData(
          USER_QUERY_KEY,
          withPreferences(previous, patch),
        );
      }
      return { previous };
    },
    onError: (_error, _patch, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(USER_QUERY_KEY, context.previous);
      }
    },
    onSuccess: (preferences) => {
      queryClient.setQueryData<User | null>(USER_QUERY_KEY, (user) =>
        user ? withPreferences(user, preferences) : user,
      );
    },
  });
}
