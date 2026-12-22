import { HttpStatus } from '@goodnight-dev/http';
import { waitFor } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient } from '@/lib/api-client';
import { createTestQueryClient } from '@/testing/setup';

import {
  CAMPAIGN_ID,
  OWNED_CAMPAIGN,
  page,
  STRAHD_BOOK,
  toSummary,
} from '../../__tests__/campaign-fixtures';
import { getCampaignQueryOptions, prefetchCampaign } from '../get-campaign';
import { getCampaignBooksQueryOptions } from '../get-campaign-books';
import { getCampaignsQueryOptions, prefetchCampaigns } from '../get-campaigns';

const mock = new MockAdapter(apiClient);

afterEach(() => {
  mock.reset();
});

describe('prefetchCampaigns and prefetchCampaign', () => {
  it('warm the list and the detail caches in the background', async () => {
    mock
      .onGet('/v1/campaigns')
      .reply(HttpStatus.OK, page([toSummary(OWNED_CAMPAIGN)]));
    mock
      .onGet(`/v1/campaigns/${CAMPAIGN_ID}`)
      .reply(HttpStatus.OK, OWNED_CAMPAIGN, { ETag: '"v1"' });
    const queryClient = createTestQueryClient();

    prefetchCampaigns(queryClient);
    prefetchCampaign(queryClient, CAMPAIGN_ID);

    await waitFor(() => {
      expect(
        queryClient.getQueryData(getCampaignQueryOptions(CAMPAIGN_ID).queryKey),
      ).toStrictEqual({ body: OWNED_CAMPAIGN, etag: '"v1"' });
    });
    expect(
      queryClient.getQueryData(getCampaignsQueryOptions().queryKey)?.data,
    ).toHaveLength(1);
  });
});

describe('getCampaignsQueryOptions', () => {
  it('lists the campaigns the user runs or plays in, by name', async () => {
    mock
      .onGet('/v1/campaigns')
      .reply(HttpStatus.OK, page([toSummary(OWNED_CAMPAIGN)]));

    const list = await createTestQueryClient().query(
      getCampaignsQueryOptions(),
    );

    expect(list.data).toHaveLength(1);
    expect(mock.history.get[0]?.params).toMatchObject({
      order_by: 'name:asc',
    });
  });
});

describe('getCampaignQueryOptions', () => {
  it('keys the detail under the campaigns root', () => {
    expect(getCampaignQueryOptions(CAMPAIGN_ID).queryKey).toStrictEqual([
      'campaigns',
      'detail',
      CAMPAIGN_ID,
    ]);
  });

  it('resolves the campaign with the ETag it was served with', async () => {
    mock
      .onGet(`/v1/campaigns/${CAMPAIGN_ID}`)
      .reply(HttpStatus.OK, OWNED_CAMPAIGN, { ETag: '"v1"' });

    const version = await createTestQueryClient().query(
      getCampaignQueryOptions(CAMPAIGN_ID),
    );

    expect(version).toStrictEqual({ body: OWNED_CAMPAIGN, etag: '"v1"' });
  });
});

describe('getCampaignBooksQueryOptions', () => {
  it("nests the campaign's books under its detail key", () => {
    expect(getCampaignBooksQueryOptions(CAMPAIGN_ID).queryKey).toStrictEqual([
      ...getCampaignQueryOptions(CAMPAIGN_ID).queryKey,
      'books',
    ]);
  });

  it("lists the campaign's enabled books by name", async () => {
    mock
      .onGet(`/v1/campaigns/${CAMPAIGN_ID}/books`)
      .reply(HttpStatus.OK, page([STRAHD_BOOK]));

    const list = await createTestQueryClient().query(
      getCampaignBooksQueryOptions(CAMPAIGN_ID),
    );

    expect(list.data).toStrictEqual([STRAHD_BOOK]);
    expect(mock.history.get[0]?.params).toMatchObject({
      order_by: 'name:asc',
    });
  });
});
