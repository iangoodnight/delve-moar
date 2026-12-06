import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import { getCampaignQueryOptions } from './get-campaign';
import type {
  CampaignBook,
  CampaignBookListResponse,
} from './get-campaign-books';
import { getCampaignBooksQueryOptions } from './get-campaign-books';
import { CAMPAIGNS_QUERY_KEY } from './get-campaigns';

export interface CampaignBookArgs {
  readonly campaignId: string;
  readonly book: CampaignBook;
}

// shared by enable and disable, so one settles only after both are idle
const CAMPAIGN_BOOK_MUTATION_KEY = [...CAMPAIGNS_QUERY_KEY, 'books'] as const;

function bookUrl({ campaignId, book }: CampaignBookArgs): string {
  return `/v1/campaigns/${campaignId}/books/${book.id}`;
}

async function enableBook(args: CampaignBookArgs): Promise<void> {
  await apiClient.put(bookUrl(args));
}

async function disableBook(args: CampaignBookArgs): Promise<void> {
  await apiClient.delete(bookUrl(args));
}

function byName(a: CampaignBook, b: CampaignBook): number {
  return a.name.localeCompare(b.name);
}

function withBook(
  list: CampaignBookListResponse,
  book: CampaignBook,
): CampaignBookListResponse {
  if (list.data.some(({ id }) => id === book.id)) {
    return list;
  }
  return { ...list, data: [...list.data, book].toSorted(byName) };
}

function withoutBook(
  list: CampaignBookListResponse,
  book: CampaignBook,
): CampaignBookListResponse {
  return { ...list, data: list.data.filter(({ id }) => id !== book.id) };
}

// optimistic: the toggle and the list flip at once, roll back on failure,
// and reconcile with the server once the last toggle in a burst settles
function useCampaignBookMutation(
  mutationFn: (args: CampaignBookArgs) => Promise<void>,
  applyOptimistic: (
    list: CampaignBookListResponse,
    book: CampaignBook,
  ) => CampaignBookListResponse,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: CAMPAIGN_BOOK_MUTATION_KEY,
    mutationFn,
    onMutate: async ({ campaignId, book }) => {
      const { queryKey } = getCampaignBooksQueryOptions(campaignId);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData(queryKey);
      if (previous !== undefined) {
        queryClient.setQueryData(queryKey, applyOptimistic(previous, book));
      }
      return { previous };
    },
    onError: (_error, { campaignId }, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(
          getCampaignBooksQueryOptions(campaignId).queryKey,
          context.previous,
        );
      }
    },
    onSettled: (_data, _error, { campaignId }) => {
      // a refetch mid-burst would overwrite the newer optimistic state
      if (
        queryClient.isMutating({ mutationKey: CAMPAIGN_BOOK_MUTATION_KEY }) > 1
      ) {
        return;
      }
      // the books moved, and with them the detail's book count and etag; the
      // roster, also under the detail's key, didn't
      void queryClient.invalidateQueries({
        queryKey: getCampaignQueryOptions(campaignId).queryKey,
        exact: true,
      });
      void queryClient.invalidateQueries({
        queryKey: getCampaignBooksQueryOptions(campaignId).queryKey,
      });
    },
  });
}

export function useEnableCampaignBook() {
  return useCampaignBookMutation(enableBook, withBook);
}

export function useDisableCampaignBook() {
  return useCampaignBookMutation(disableBook, withoutBook);
}
