import { HttpStatus } from '@goodnight-dev/http';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient, ApiError } from '@/lib/api-client';
import { createTestQueryClient } from '@/testing/setup';

import {
  CAMPAIGN_ID,
  CAMPAIGN_INVITES,
  errorBody,
  QUILL_INVITE,
} from '../../__tests__/campaign-fixtures';
import { useInvitePlayer, useRevokeInvite } from '../campaign-invites';
import { getCampaignInvitesQueryOptions } from '../get-campaign-invites';
import { getCampaignMembersQueryOptions } from '../get-campaign-members';

const INVITES_KEY = getCampaignInvitesQueryOptions(CAMPAIGN_ID).queryKey;
const MEMBERS_KEY = getCampaignMembersQueryOptions(CAMPAIGN_ID).queryKey;
const INVITES_URL = `/v1/campaigns/${CAMPAIGN_ID}/invites`;

const mock = new MockAdapter(apiClient);

function renderInviteHooks() {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(INVITES_KEY, [...CAMPAIGN_INVITES]);
  queryClient.setQueryData(MEMBERS_KEY, []);
  function Wrapper({ children }: Readonly<{ children: ReactNode }>) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  const { result } = renderHook(
    () => ({ invite: useInvitePlayer(), revoke: useRevokeInvite() }),
    { wrapper: Wrapper },
  );
  return { queryClient, result };
}

afterEach(() => {
  mock.reset();
});

describe('useInvitePlayer', () => {
  it('invites by handle and refreshes the pending invites, not the roster', async () => {
    mock.onPost(INVITES_URL).reply(HttpStatus.CREATED, QUILL_INVITE);
    const { queryClient, result } = renderInviteHooks();

    await result.current.invite.mutateAsync({
      campaignId: CAMPAIGN_ID,
      handle: 'quill',
    });

    expect(JSON.parse(String(mock.history.post[0]?.data))).toStrictEqual({
      handle: 'quill',
    });
    expect(queryClient.getQueryState(INVITES_KEY)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(MEMBERS_KEY)?.isInvalidated).toBe(false);
  });

  it('leaves its refusals to the form instead of the global toast', async () => {
    mock
      .onPost(INVITES_URL)
      .reply(
        HttpStatus.CONFLICT,
        errorBody(HttpStatus.CONFLICT, 'ALREADY_INVITED'),
      );
    const { queryClient, result } = renderInviteHooks();

    await expect(
      result.current.invite.mutateAsync({
        campaignId: CAMPAIGN_ID,
        handle: 'quill',
      }),
    ).rejects.toThrow(ApiError);

    const [mutation] = queryClient.getMutationCache().getAll();
    expect(mutation?.meta).toStrictEqual({ suppressErrorToast: true });
    expect(queryClient.getQueryState(INVITES_KEY)?.isInvalidated).toBe(false);
  });
});

describe('useRevokeInvite', () => {
  it('deletes the invite and refreshes the pending invites', async () => {
    mock
      .onDelete(`/v1/campaign-invites/${QUILL_INVITE.id}`)
      .reply(HttpStatus.NO_CONTENT);
    const { queryClient, result } = renderInviteHooks();

    await result.current.revoke.mutateAsync({
      campaignId: CAMPAIGN_ID,
      inviteId: QUILL_INVITE.id,
    });

    expect(mock.history.delete).toHaveLength(1);
    expect(queryClient.getQueryState(INVITES_KEY)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(MEMBERS_KEY)?.isInvalidated).toBe(false);
  });
});
