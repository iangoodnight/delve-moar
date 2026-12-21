import type { Preview } from '@storybook/react-vite';

import type { User } from '@/lib/auth';
import { notify } from '@/lib/notifications';
import { currentUser } from '@/testing/msw/auth';

import { worker } from './msw';

// parameters.auth signs a story in as its user; without it a story is
// signed out
interface AuthParameters {
  user?: User;
}

const EXPIRED_COOKIE = 'dm_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT';

// the session cookie can sit at this page's path or at the root (the dev
// server's, or the local app's on the same host), so both go, with any
// toasts the last story left
function clearSession() {
  document.cookie = EXPIRED_COOKIE;
  document.cookie = `${EXPIRED_COOKIE}; path=/`;
  notify.dismiss();
}

// listed before mswAddon, so a story's own handlers, added after its
// /v1/auth/me answer, take precedence over it
export const sessionAddon = {
  beforeEach: ({ parameters }) => {
    clearSession();
    const { user } = (parameters as { auth?: AuthParameters }).auth ?? {};
    if (user) {
      document.cookie = 'dm_csrf=story-session';
      worker.use(currentUser(user));
    }
    return clearSession;
  },
} satisfies Preview;
