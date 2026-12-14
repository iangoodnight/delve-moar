import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiClient } from '@/lib/api-client';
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

// a reply the test resolves by hand, to look at the optimistic state first
function deferredReply() {
  const reply: { resolve: () => void } = { resolve: () => undefined };
  const handler = () =>
    new Promise<[number]>((resolve) => {
      reply.resolve = () => {
        resolve([204]);
      };
    });
  return { reply, handler };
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
      enable: useEnableCampaignBook(),
      disable: useDisableCampaignBook(),
    }),
    { wrapper: Wrapper },
  );
  return { queryClient, result };
}

function bookNames(queryClient: ReturnType<typeof createTestQueryClient>) {
  return queryClient.getQueryData(BOOKS_KEY)?.data.map(({ name }) => name);
}

afterEach(() => {
  mock.reset();
});

describe('useEnableCampaignBook', () => {
  it('adds the book to the list, in name order, before the server answers', async () => {
    const { reply, handler } = deferredReply();
    mock.onPut(VAMPIRE_URL).reply(handler);
    const { queryClient, result } = renderBooksHooks();

    result.current.enable.mutate({
      campaignId: CAMPAIGN_ID,
      book: VAMPIRE_BOOK,
    });

    await waitFor(() => {
      expect(bookNames(queryClient)).toEqual([
        'Curse of Strahd prep',
        'Vampire spawn and friends',
      ]);
    });
    expect(mock.history.put).toHaveLength(1);
    reply.resolve();
  });

  it('rolls the list back when the server refuses', async () => {
    mock.onPut(VAMPIRE_URL).reply(403, errorBody(403, 'FORBIDDEN'));
    const { queryClient, result } = renderBooksHooks();

    await result.current.enable
      .mutateAsync({ campaignId: CAMPAIGN_ID, book: VAMPIRE_BOOK })
      .catch(() => undefined);

    expect(bookNames(queryClient)).toEqual(['Curse of Strahd prep']);
  });

  it('reconciles the books and the detail, whose book count moved, but not the roster', async () => {
    mock.onPut(VAMPIRE_URL).reply(204);
    const { queryClient, result } = renderBooksHooks();
    queryClient.setQueryData(MEMBERS_KEY, []);

    await result.current.enable.mutateAsync({
      campaignId: CAMPAIGN_ID,
      book: VAMPIRE_BOOK,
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
      campaignId: CAMPAIGN_ID,
      book: VAMPIRE_BOOK,
    });
    const disabling = result.current.disable.mutateAsync({
      campaignId: CAMPAIGN_ID,
      book: STRAHD_BOOK,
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
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(bookNames(queryClient)).toEqual(['Vampire spawn and friends']);
  });
});

describe('useDisableCampaignBook', () => {
  it('drops the book from the list before the server answers', async () => {
    const { reply, handler } = deferredReply();
    mock.onDelete(STRAHD_URL).reply(handler);
    const { queryClient, result } = renderBooksHooks();

    result.current.disable.mutate({
      campaignId: CAMPAIGN_ID,
      book: STRAHD_BOOK,
    });

    await waitFor(() => {
      expect(bookNames(queryClient)).toEqual([]);
    });
    expect(mock.history.delete).toHaveLength(1);
    reply.resolve();
  });
});
