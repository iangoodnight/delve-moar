import { createContext, use } from 'react';

// counts the app root feeds the navs, since layouts can't reach into features
export interface NavCounts {
  // invites waiting on the reader, marked on the campaigns links
  readonly pendingInvites: number;
}

export const NavCountsContext = createContext<NavCounts>({ pendingInvites: 0 });

export function useNavCounts(): NavCounts {
  return use(NavCountsContext);
}

// a bare number in a link's or button's name says nothing; these words do
export function pendingInvitesText(count: number): string {
  return `${String(count)} pending invite${count === 1 ? '' : 's'}`;
}
