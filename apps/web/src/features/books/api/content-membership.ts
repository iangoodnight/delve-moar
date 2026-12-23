import type { UseMutationResult } from '@tanstack/react-query';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import { BOOKS_QUERY_KEY } from './get-books';

export type ContentType = 'item' | 'monster' | 'spell';

const PATH_SEGMENT: Record<ContentType, string> = {
  item: 'items',
  monster: 'monsters',
  spell: 'spells',
};

export interface ContentMembershipArgs {
  readonly bookId: string;
  readonly contentId: string;
  readonly contentType: ContentType;
}

export function useAddContentToBook(): UseMutationResult<
  void,
  Error,
  ContentMembershipArgs
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: addContentToBook,
    onSuccess: (_data, variables) => {
      invalidateAfterMembership(queryClient, variables.contentType);
    },
  });
}

export function useRemoveContentFromBook(): UseMutationResult<
  void,
  Error,
  ContentMembershipArgs
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: removeContentFromBook,
    onSuccess: (_data, variables) => {
      invalidateAfterMembership(queryClient, variables.contentType);
    },
  });
}

async function addContentToBook(args: ContentMembershipArgs): Promise<void> {
  await apiClient.put(membershipUrl(args));
}

// Invalidate the books tree (My Books counts, book contents) and the affected
// content type (its detail carries book_memberships; its lists carry badges).
// PATH_SEGMENT doubles as the content query-key root: get-monster keys on
// ['monsters', ...], etc.
function invalidateAfterMembership(
  queryClient: ReturnType<typeof useQueryClient>,
  contentType: ContentType,
) {
  queryClient.invalidateQueries({ queryKey: BOOKS_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: [PATH_SEGMENT[contentType]] });
}

function membershipUrl({
  bookId,
  contentId,
  contentType,
}: ContentMembershipArgs): string {
  return `/v1/books/${bookId}/${PATH_SEGMENT[contentType]}/${contentId}`;
}

async function removeContentFromBook(
  args: ContentMembershipArgs,
): Promise<void> {
  await apiClient.delete(membershipUrl(args));
}
