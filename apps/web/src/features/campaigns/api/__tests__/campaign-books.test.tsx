import { HttpStatus } from '@goodnight-dev/http';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiClient, ApiError } from '@/lib/api-client';
import { createTestQueryClient } from '@/testing/setup';

import {
  CAMPAIGN_ID,
  errorBody,
  OWNED_CAMPAIGN,
  page,
  STRAHD_BOOK,
  VAMPIRE_BOOK,
} from '../../__tests__/campaign-fixtures';
import {
  useDisableCampaignBook,
  useEnableCampaignBook,
} from '../campaign-books';
import { getCampaignQueryOptions } from '../get-campaign';
import { getCampaignBooksQueryOptions } from '../get-campaign-books';
import { getCampaignMembersQueryOptions } from '../get-campaign-members';

const BOOKS_KEY = getCampaignBooksQueryOptions(CAMPAIGN_ID).queryKey;
const DETAIL_KEY = getCampaignQueryOptions(CAMPAIGN_ID).queryKey;
const MEMBERS_KEY = getCampaignMembersQueryOptions(CAMPAIGN_ID).queryKey;
const VAMPIRE_URL = `/v1/campaigns/${CAMPAIGN_ID}/books/${VAMPIRE_BOOK.id}`;
const STRAHD_URL = `/v1/campaigns/${CAMPAIGN_ID}/books/${STRAHD_BOOK.id}`;

const mock = new MockAdapter(apiClient);

function bookNames(queryClient: ReturnType<typeof createTestQueryClient>) {
  return queryClient.getQueryData(BOOKS_KEY)?.data.map(({ name }) => name);
}

// a reply the test resolves by hand, to look at the optimistic state first
function deferredReply() {
  const reply: { resolve: () => void } = { resolve: () => undefined };
  const handler = async () =>
    await new Promise<[number]>((resolve) => {
      reply.resolve = () => {
        resolve([HttpStatus.NO_CONTENT]);
      };
    });
  return { handler, reply };
}

function renderBooksHooks() {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(BOOKS_KEY, page([STRAHD_BOOK]));
  queryClient.setQueryData(DETAIL_KEY, { body: OWNED_CAMPAIGN, etag: '"v1"' });
  function Wrapper({ children }: Readonly<{ children: ReactNode }>) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  const { result } = renderHook(
    () => ({
      disable: useDisableCampaignBook(),
      enable: useEnableCampaignBook(),
    }),
    { wrapper: Wrapper },
  );
  return { queryClient, result };
}

afterEach(() => {
  mock.reset();
});

describe('useEnableCampaignBook', () => {
  it('adds the book to the list, in name order, before the server answers', async () => {
    const { handler, reply } = deferredReply();
    mock.onPut(VAMPIRE_URL).reply(handler);
    const { queryClient, result } = renderBooksHooks();

    result.current.enable.mutate({
      book: VAMPIRE_BOOK,
      campaignId: CAMPAIGN_ID,
    });

    await waitFor(() => {
      expect(bookNames(queryClient)).toStrictEqual([
        'Curse of Strahd prep',
        'Vampire spawn and friends',
      ]);
    });
    expect(mock.history.put).toHaveLength(1);
    reply.resolve();
  });

  it('rolls the list back when the server refuses', async () => {
    mock
      .onPut(VAMPIRE_URL)
      .reply(
        HttpStatus.FORBIDDEN,
        errorBody(HttpStatus.FORBIDDEN, 'FORBIDDEN'),
      );
    const { queryClient, result } = renderBooksHooks();

    await expect(
      result.current.enable.mutateAsync({
        book: VAMPIRE_BOOK,
        campaignId: CAMPAIGN_ID,
      }),
    ).rejects.toThrow(ApiError);

    expect(bookNames(queryClient)).toStrictEqual(['Curse of Strahd prep']);
  });

  it('reconciles the books and the detail, whose book count moved, but not the roster', async () => {
    mock.onPut(VAMPIRE_URL).reply(HttpStatus.NO_CONTENT);
    const { queryClient, result } = renderBooksHooks();
    queryClient.setQueryData(MEMBERS_KEY, []);

    await result.current.enable.mutateAsync({
      book: VAMPIRE_BOOK,
      campaignId: CAMPAIGN_ID,
    });

    expect(queryClient.getQueryState(BOOKS_KEY)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(DETAIL_KEY)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(MEMBERS_KEY)?.isInvalidated).toBe(false);
  });

  it('waits for the last toggle in a burst before reconciling', async () => {
    const first = deferredReply();
    const second = deferredReply();
    mock.onPut(VAMPIRE_URL).reply(first.handler);
    mock.onDelete(STRAHD_URL).reply(second.handler);
    const { queryClient, result } = renderBooksHooks();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const enabling = result.current.enable.mutateAsync({
      book: VAMPIRE_BOOK,
      campaignId: CAMPAIGN_ID,
    });
    const disabling = result.current.disable.mutateAsync({
      book: STRAHD_BOOK,
      campaignId: CAMPAIGN_ID,
    });
    await waitFor(() => {
      expect(mock.history.delete).toHaveLength(1);
    });

    first.reply.resolve();
    await enabling;
    expect(invalidate).not.toHaveBeenCalled();

    second.reply.resolve();
    await disabling;
    // one reconcile: the detail and its books
    const detailAndBooks = 2;
    expect(invalidate).toHaveBeenCalledTimes(detailAndBooks);
    expect(bookNames(queryClient)).toStrictEqual(['Vampire spawn and friends']);
  });
});

describe('useDisableCampaignBook', () => {
  it('drops the book from the list before the server answers', async () => {
    const { handler, reply } = deferredReply();
    mock.onDelete(STRAHD_URL).reply(handler);
    const { queryClient, result } = renderBooksHooks();

    result.current.disable.mutate({
      book: STRAHD_BOOK,
      campaignId: CAMPAIGN_ID,
    });

    await waitFor(() => {
      expect(bookNames(queryClient)).toStrictEqual([]);
    });
    expect(mock.history.delete).toHaveLength(1);
    reply.resolve();
  });
});
