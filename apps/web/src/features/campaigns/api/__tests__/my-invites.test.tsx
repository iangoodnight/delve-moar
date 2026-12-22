import { HttpStatus } from '@goodnight-dev/http';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient, ApiError } from '@/lib/api-client';
import { createTestQueryClient } from '@/testing/setup';

import {
  errorBody,
  MEMBER_CAMPAIGN,
  MY_INVITES,
  page,
  TOMB_INVITE,
} from '../../__tests__/campaign-fixtures';
import { getCampaignQueryOptions } from '../get-campaign';
import { getCampaignsQueryOptions } from '../get-campaigns';
import { getMyInvitesQueryOptions } from '../get-my-invites';
import { useAcceptInvite, useDeclineInvite } from '../my-invites';

const MY_INVITES_KEY = getMyInvitesQueryOptions().queryKey;
const LIST_KEY = getCampaignsQueryOptions().queryKey;
const DETAIL_KEY = getCampaignQueryOptions(TOMB_INVITE.campaignId).queryKey;
const JOIN_URL = `/v1/campaigns/${TOMB_INVITE.campaignId}/members`;

const mock = new MockAdapter(apiClient);

function isInvalidated(
  queryClient: ReturnType<typeof createTestQueryClient>,
  queryKey: readonly unknown[],
) {
  return queryClient.getQueryState(queryKey)?.isInvalidated;
}

function renderMyInviteHooks() {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(MY_INVITES_KEY, [...MY_INVITES]);
  queryClient.setQueryData(LIST_KEY, page([]));
  // a view of the campaign cached before joining it
  queryClient.setQueryData(DETAIL_KEY, { body: MEMBER_CAMPAIGN, etag: '"v1"' });
  function Wrapper({ children }: Readonly<{ children: ReactNode }>) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  const { result } = renderHook(
    () => ({ accept: useAcceptInvite(), decline: useDeclineInvite() }),
    { wrapper: Wrapper },
  );
  return { queryClient, result };
}

afterEach(() => {
  mock.reset();
});

describe('useAcceptInvite', () => {
  it('joins with the invite, then refreshes the invites, the campaigns, and the campaign', async () => {
    mock.onPost(JOIN_URL).reply(HttpStatus.CREATED, {
      joinedAt: '2026-07-04T12:00:00Z',
      user: { username: 'mara' },
    });
    const { queryClient, result } = renderMyInviteHooks();

    await result.current.accept.mutateAsync(TOMB_INVITE);

    expect(JSON.parse(String(mock.history.post[0]?.data))).toStrictEqual({
      inviteId: TOMB_INVITE.id,
    });
    expect(isInvalidated(queryClient, MY_INVITES_KEY)).toBe(true);
    expect(isInvalidated(queryClient, LIST_KEY)).toBe(true);
    expect(isInvalidated(queryClient, DETAIL_KEY)).toBe(true);
  });

  it('still refreshes the invites when this one has lapsed', async () => {
    mock
      .onPost(JOIN_URL)
      .reply(
        HttpStatus.NOT_FOUND,
        errorBody(HttpStatus.NOT_FOUND, 'RESOURCE_NOT_FOUND'),
      );
    const { queryClient, result } = renderMyInviteHooks();

    await expect(
      result.current.accept.mutateAsync(TOMB_INVITE),
    ).rejects.toThrow(ApiError);

    expect(isInvalidated(queryClient, MY_INVITES_KEY)).toBe(true);
    expect(isInvalidated(queryClient, LIST_KEY)).toBe(false);
  });
});

describe('useDeclineInvite', () => {
  it('deletes the invite and refreshes the invites, not the campaigns', async () => {
    mock
      .onDelete(`/v1/campaign-invites/${TOMB_INVITE.id}`)
      .reply(HttpStatus.NO_CONTENT);
    const { queryClient, result } = renderMyInviteHooks();

    await result.current.decline.mutateAsync(TOMB_INVITE);

    expect(mock.history.delete).toHaveLength(1);
    expect(isInvalidated(queryClient, MY_INVITES_KEY)).toBe(true);
    expect(isInvalidated(queryClient, LIST_KEY)).toBe(false);
  });
});
