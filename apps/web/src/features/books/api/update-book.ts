import type { components } from '@delvemoar/api-types';
import type { UseMutationResult } from '@tanstack/react-query';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import type { Book } from './get-book';
import { BOOKS_QUERY_KEY } from './get-books';

export type BookUpdate = components['schemas']['BookUpdate'];

interface UpdateBookArgs {
  readonly bookId: string;
  readonly data: BookUpdate;
}

// the API takes PATCH bodies as JSON Merge Patch; plain JSON is deprecated
const MERGE_PATCH = 'application/merge-patch+json';

export function useUpdateBook(): UseMutationResult<
  Book,
  Error,
  UpdateBookArgs
> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateBook,
    onSuccess: (book) => {
      queryClient.setQueryData(
        [...BOOKS_QUERY_KEY, 'detail', book.id] as const,
        book,
      );
      queryClient.invalidateQueries({ queryKey: BOOKS_QUERY_KEY });
    },
  });
}

async function updateBook({ bookId, data }: UpdateBookArgs): Promise<Book> {
  return await apiClient.patch<Book>(`/v1/books/${bookId}`, data, {
    headers: { 'Content-Type': MERGE_PATCH },
  });
}
