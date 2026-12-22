import { HttpStatus } from '@goodnight-dev/http';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiClient } from '@/lib/api-client';
import { createTestQueryClient } from '@/testing/setup';

import {
  CAMPAIGN_ID,
  MEMBERS,
  OWNED_CAMPAIGN,
  page,
  STRAHD_BOOK,
} from '../../__tests__/campaign-fixtures';
import { useLeaveCampaign, useRemovePlayer } from '../campaign-members';
import { getCampaignQueryOptions } from '../get-campaign';
import { getCampaignBooksQueryOptions } from '../get-campaign-books';
import { getCampaignMembersQueryOptions } from '../get-campaign-members';
import { getCampaignsQueryOptions } from '../get-campaigns';

const DETAIL_KEY = getCampaignQueryOptions(CAMPAIGN_ID).queryKey;
const BOOKS_KEY = getCampaignBooksQueryOptions(CAMPAIGN_ID).queryKey;
const MEMBERS_KEY = getCampaignMembersQueryOptions(CAMPAIGN_ID).queryKey;
const LIST_KEY = getCampaignsQueryOptions().queryKey;

const mock = new MockAdapter(apiClient);

function renderMemberHooks() {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(DETAIL_KEY, { body: OWNED_CAMPAIGN, etag: '"v1"' });
  queryClient.setQueryData(BOOKS_KEY, page([STRAHD_BOOK]));
  queryClient.setQueryData(MEMBERS_KEY, [...MEMBERS]);
  queryClient.setQueryData(LIST_KEY, page([]));
  function Wrapper({ children }: Readonly<{ children: ReactNode }>) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  const { result } = renderHook(
    () => ({ leave: useLeaveCampaign(), remove: useRemovePlayer() }),
    { wrapper: Wrapper },
  );
  return { queryClient, result };
}

afterEach(() => {
  mock.reset();
});

describe('useRemovePlayer', () => {
  it('removes the player by handle and refreshes the roster and the player count', async () => {
    mock
      .onDelete(`/v1/campaigns/${CAMPAIGN_ID}/members/sable`)
      .reply(HttpStatus.NO_CONTENT);
    const { queryClient, result } = renderMemberHooks();

    await result.current.remove.mutateAsync({
      campaignId: CAMPAIGN_ID,
      handle: 'sable',
    });

    expect(mock.history.delete).toHaveLength(1);
    expect(queryClient.getQueryState(MEMBERS_KEY)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(DETAIL_KEY)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(BOOKS_KEY)?.isInvalidated).toBe(false);
  });
});

describe('useLeaveCampaign', () => {
  it('leaves by handle and refreshes the campaign list', async () => {
    mock
      .onDelete(`/v1/campaigns/${CAMPAIGN_ID}/members/theo`)
      .reply(HttpStatus.NO_CONTENT);
    const { queryClient, result } = renderMemberHooks();

    await result.current.leave.mutateAsync({
      campaignId: CAMPAIGN_ID,
      handle: 'theo',
    });

    expect(mock.history.delete).toHaveLength(1);
    expect(queryClient.getQueryState(LIST_KEY)?.isInvalidated).toBe(true);
  });

  it('marks the campaign stale without refetching what the reader can no longer see', async () => {
    mock
      .onDelete(`/v1/campaigns/${CAMPAIGN_ID}/members/theo`)
      .reply(HttpStatus.NO_CONTENT);
    const { queryClient, result } = renderMemberHooks();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    await result.current.leave.mutateAsync({
      campaignId: CAMPAIGN_ID,
      handle: 'theo',
    });

    expect(invalidate).toHaveBeenCalledWith({
      queryKey: DETAIL_KEY,
      refetchType: 'none',
    });
    expect(queryClient.getQueryState(MEMBERS_KEY)?.isInvalidated).toBe(true);
  });
});
