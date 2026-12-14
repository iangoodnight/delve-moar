import { paths } from '@/config/paths';
import { prefetchOwnedBooks } from '@/features/books/api';
import { prefetchCampaigns, prefetchMyInvites } from '@/features/campaigns/api';
import { prefetchItems } from '@/features/items/api';
import { prefetchMonsters } from '@/features/monsters/api';
import { prefetchSpells } from '@/features/spells/api';
import { getPreferredEdition } from '@/hooks/use-preferred-edition';
import type { PrefetchRegistry } from '@/lib/prefetch';

// keyed by each nav link's exact `to`. in the app layer because it imports
// feature helpers, which components (where the nav lives) may not.
export const navPrefetch: PrefetchRegistry = {
  // each list opens on the viewer's preferred edition, so warm that one
  [paths.monsters.path]: (queryClient) => {
    prefetchMonsters(queryClient, {
      edition: getPreferredEdition(queryClient),
    });
  },
  [paths.items.path]: (queryClient) => {
    prefetchItems(queryClient, { edition: getPreferredEdition(queryClient) });
  },
  [paths.spells.path]: (queryClient) => {
    prefetchSpells(queryClient, { edition: getPreferredEdition(queryClient) });
  },
  [paths.accountBooks.path]: prefetchOwnedBooks,
  // the page opens with the reader's invites above their campaigns
  [paths.accountCampaigns.path]: (queryClient) => {
    prefetchCampaigns(queryClient);
    prefetchMyInvites(queryClient);
  },
};
