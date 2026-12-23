import type { components } from '@delvemoar/api-types';
import type { UseMutationResult } from '@tanstack/react-query';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiClient } from '@/lib/api-client';

import type { Book } from './get-book';
import { BOOKS_QUERY_KEY } from './get-books';

export type BookCreate = components['schemas']['BookCreate'];

export function useCreateBook(): UseMutationResult<Book, Error, BookCreate> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createBook,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BOOKS_QUERY_KEY });
    },
  });
}

async function createBook(data: BookCreate): Promise<Book> {
  return await apiClient.post<Book>('/v1/books', data);
}
