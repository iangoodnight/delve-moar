import { useLocalStorage } from '@goodnight-dev/react-hooks';
import type { QueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { Edition } from '@/constants/editions';
import { DEFAULT_EDITION, parseEdition } from '@/constants/editions';
import type { User } from '@/lib/auth';
import { USER_QUERY_KEY, useUpdatePreferences, useUser } from '@/lib/auth';

// anonymous visitors' choice; signed-in users keep theirs on the account
export const EDITION_STORAGE_KEY = 'delve-moar:edition';

// non-hook variant for route prefetches, which run outside render
export function getPreferredEdition(queryClient: QueryClient): Edition {
  const user = queryClient.getQueryData<User | null>(USER_QUERY_KEY);
  return resolve(user, readStoredEdition());
}

// the account's saved edition, else this browser's, else the API default
export function usePreferredEdition(): Edition {
  const user = useUser();
  const [stored] = useLocalStorage<unknown>(EDITION_STORAGE_KEY, null);
  return resolve(user, stored);
}

// saves a choice as the viewer's default: on the account when signed in,
// in this browser otherwise
export function useRememberEdition(): (edition: Edition) => void {
  const user = useUser();
  const [, setStored] = useLocalStorage<unknown>(EDITION_STORAGE_KEY, null);
  const { mutate } = useUpdatePreferences();

  return useCallback(
    (edition: Edition) => {
      if (user === null) {
        setStored(edition);
      } else if (user.preferences.preferredEdition !== edition) {
        mutate({ preferredEdition: edition });
      }
    },
    [mutate, setStored, user],
  );
}

function readStoredEdition(): unknown {
  try {
    const raw = window.localStorage.getItem(EDITION_STORAGE_KEY);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

function resolve(user: User | null | undefined, stored: unknown): Edition {
  return (
    user?.preferences.preferredEdition ??
    parseEdition(stored) ??
    DEFAULT_EDITION
  );
}
