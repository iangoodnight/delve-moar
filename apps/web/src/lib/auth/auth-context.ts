import { createContext, use } from 'react';

import type { User } from './api';

export interface AuthContextValue {
  readonly status: AuthStatus;
  readonly user: User | null;
}

export type AuthStatus = 'anonymous' | 'authenticated' | 'loading';

// Kept in its own (component-free) module so the provider file can export
// only its component, satisfying react-refresh/only-export-components.
export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = use(AuthContext);
  if (value === null) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return value;
}

export function useUser(): User | null {
  return useAuth().user;
}
