import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient, ApiError } from '@/lib/api-client';
import { createTestQueryClient } from '@/testing/setup';

import {
  CAMPAIGN_ID,
  errorBody,
  OWNED_CAMPAIGN,
} from '../../__tests__/campaign-fixtures';
import { getCampaignQueryOptions } from '../get-campaign';
import { CampaignEditConflict, useUpdateCampaign } from '../update-campaign';

const URL = `/v1/campaigns/${CAMPAIGN_ID}`;
const BASE = { body: OWNED_CAMPAIGN, etag: '"v1"' };
const RENAMED = { ...OWNED_CAMPAIGN, name: 'The Mists Close In' };
// a rename: the merge patch carries only the field the user changed
const CHANGES = { name: RENAMED.name };

const mock = new MockAdapter(apiClient);

function renderUpdate() {
  const queryClient = createTestQueryClient();
  function Wrapper({ children }: Readonly<{ children: ReactNode }>) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  const { result } = renderHook(() => useUpdateCampaign(), {
    wrapper: Wrapper,
  });
  return { queryClient, result };
}

afterEach(() => {
  mock.reset();
});

describe('useUpdateCampaign', () => {
  it('sends a merge patch conditioned on the base ETag and caches the reply', async () => {
    mock.onPatch(URL).reply(200, RENAMED, { ETag: '"v2"' });
    const { queryClient, result } = renderUpdate();

    await result.current.mutateAsync({
      base: BASE,
      campaignId: CAMPAIGN_ID,
      data: CHANGES,
    });

    const headers = mock.history.patch[0]?.headers;
    expect(headers?.['If-Match']).toBe('"v1"');
    expect(headers?.['Content-Type']).toBe('application/merge-patch+json');
    expect(
      queryClient.getQueryData(getCampaignQueryOptions(CAMPAIGN_ID).queryKey),
    ).toEqual({ body: RENAMED, etag: '"v2"' });
  });

  it('sends the write unconditionally when the base has no ETag', async () => {
    mock.onPatch(URL).reply(200, RENAMED, { ETag: '"v2"' });
    const { result } = renderUpdate();

    await result.current.mutateAsync({
      base: { body: OWNED_CAMPAIGN, etag: undefined },
      campaignId: CAMPAIGN_ID,
      data: CHANGES,
    });

    expect(mock.history.patch[0]?.headers?.['If-Match']).toBeUndefined();
  });

  it('retries against the latest ETag when only a count moved', async () => {
    mock
      .onPatch(URL)
      .replyOnce(412, errorBody(412, 'PRECONDITION_FAILED'))
      .onPatch(URL)
      .replyOnce(200, RENAMED, { ETag: '"v3"' });
    mock
      .onGet(URL)
      .reply(200, { ...OWNED_CAMPAIGN, memberCount: 1 }, { ETag: '"v2"' });
    const { result } = renderUpdate();

    const version = await result.current.mutateAsync({
      base: BASE,
      campaignId: CAMPAIGN_ID,
      data: CHANGES,
    });

    expect(version.etag).toBe('"v3"');
    expect(mock.history.patch).toHaveLength(2);
    expect(mock.history.patch[1]?.headers?.['If-Match']).toBe('"v2"');
  });

  it('retries when the change elsewhere is to a field this edit leaves out', async () => {
    const theirs = { ...OWNED_CAMPAIGN, description: 'Changed elsewhere.' };
    mock
      .onPatch(URL)
      .replyOnce(412, errorBody(412, 'PRECONDITION_FAILED'))
      .onPatch(URL)
      .replyOnce(200, { ...theirs, name: RENAMED.name }, { ETag: '"v3"' });
    mock.onGet(URL).reply(200, theirs, { ETag: '"v2"' });
    const { result } = renderUpdate();

    const version = await result.current.mutateAsync({
      base: BASE,
      campaignId: CAMPAIGN_ID,
      data: CHANGES,
    });

    expect(version.body).toMatchObject({
      description: 'Changed elsewhere.',
      name: RENAMED.name,
    });
    expect(mock.history.patch[1]?.headers?.['If-Match']).toBe('"v2"');
    expect(JSON.parse(mock.history.patch[1]?.data as string)).toEqual(CHANGES);
  });

  it('reports a conflict, with the latest version, when a written field changed', async () => {
    const theirs = { ...OWNED_CAMPAIGN, name: 'Renamed in another tab' };
    mock.onPatch(URL).reply(412, errorBody(412, 'PRECONDITION_FAILED'));
    mock.onGet(URL).reply(200, theirs, { ETag: '"v2"' });
    const { result } = renderUpdate();

    const caught: unknown = await result.current
      .mutateAsync({ base: BASE, campaignId: CAMPAIGN_ID, data: CHANGES })
      .catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(CampaignEditConflict);
    expect((caught as CampaignEditConflict).latest).toEqual({
      body: theirs,
      etag: '"v2"',
    });
    expect((caught as CampaignEditConflict).errorCode).toBe(
      'PRECONDITION_FAILED',
    );
    expect(mock.history.patch).toHaveLength(1);
  });

  it('reports a conflict when the retry is refused as well', async () => {
    mock.onPatch(URL).reply(412, errorBody(412, 'PRECONDITION_FAILED'));
    mock
      .onGet(URL)
      .reply(200, { ...OWNED_CAMPAIGN, bookCount: 2 }, { ETag: '"v2"' });
    const { result } = renderUpdate();

    await expect(
      result.current.mutateAsync({
        base: BASE,
        campaignId: CAMPAIGN_ID,
        data: CHANGES,
      }),
    ).rejects.toBeInstanceOf(CampaignEditConflict);
    expect(mock.history.patch).toHaveLength(2);
  });

  it('passes any other failure through without reloading', async () => {
    mock.onPatch(URL).reply(500, errorBody(500, 'INTERNAL'));
    const { result } = renderUpdate();

    const caught: unknown = await result.current
      .mutateAsync({ base: BASE, campaignId: CAMPAIGN_ID, data: CHANGES })
      .catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(ApiError);
    expect(caught).not.toBeInstanceOf(CampaignEditConflict);
    expect(mock.history.get).toHaveLength(0);
  });
});
