import type { UseMutationResult } from '@tanstack/react-query';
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
  readonly book: CampaignBook;
  readonly campaignId: string;
}

// the list before an optimistic toggle, to roll back to if it fails
interface CampaignBookContext {
  readonly previous: CampaignBookListResponse | undefined;
}

// shared by enable and disable, so one settles only after both are idle
const CAMPAIGN_BOOK_MUTATION_KEY = [...CAMPAIGNS_QUERY_KEY, 'books'] as const;

export function useDisableCampaignBook(): UseMutationResult<
  void,
  Error,
  CampaignBookArgs,
  CampaignBookContext
> {
  return useCampaignBookMutation(disableBook, withoutBook);
}

export function useEnableCampaignBook(): UseMutationResult<
  void,
  Error,
  CampaignBookArgs,
  CampaignBookContext
> {
  return useCampaignBookMutation(enableBook, withBook);
}

function bookUrl({ book, campaignId }: CampaignBookArgs): string {
  return `/v1/campaigns/${campaignId}/books/${book.id}`;
}

function byName(a: CampaignBook, b: CampaignBook): number {
  return a.name.localeCompare(b.name);
}

async function disableBook(args: CampaignBookArgs): Promise<void> {
  await apiClient.delete(bookUrl(args));
}

async function enableBook(args: CampaignBookArgs): Promise<void> {
  await apiClient.put(bookUrl(args));
}

// optimistic: the toggle and the list flip at once, roll back on failure,
// and reconcile with the server once the last toggle in a burst settles
function useCampaignBookMutation(
  mutationFunction: (args: CampaignBookArgs) => Promise<void>,
  applyOptimistic: (
    list: CampaignBookListResponse,
    book: CampaignBook,
  ) => CampaignBookListResponse,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: mutationFunction,
    mutationKey: CAMPAIGN_BOOK_MUTATION_KEY,
    onMutate: async ({ book, campaignId }) => {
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
      queryClient.invalidateQueries({
        exact: true,
        queryKey: getCampaignQueryOptions(campaignId).queryKey,
      });
      queryClient.invalidateQueries({
        queryKey: getCampaignBooksQueryOptions(campaignId).queryKey,
      });
    },
  });
}

function withBook(
  list: CampaignBookListResponse,
  book: CampaignBook,
): CampaignBookListResponse {
  return list.data.some(({ id }) => id === book.id)
    ? list
    : { ...list, data: [...list.data, book].toSorted(byName) };
}

function withoutBook(
  list: CampaignBookListResponse,
  book: CampaignBook,
): CampaignBookListResponse {
  return { ...list, data: list.data.filter(({ id }) => id !== book.id) };
}
