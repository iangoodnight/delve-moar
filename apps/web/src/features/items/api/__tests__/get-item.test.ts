import { HttpStatus } from '@goodnight-dev/http';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient } from '@/lib/api-client';

import { getItemQueryOptions } from '../get-item';

const minimalContent = {
  name: 'Iron Spike',
};

const minimalResponse = {
  content: minimalContent,
  contentSource: {
    attribution: 'Wizards of the Coast LLC',
    dataProvider: '5e-bits/5e-database',
    dataProviderUrl: 'https://github.com/5e-bits/5e-database',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    type: 'srd',
  },
  itemCategory: 'adventuring-gear',
  name: 'Iron Spike',
  rarity: null,
  slug: 'iron-spike',
};

describe('getItemQueryOptions', () => {
  const mock = new MockAdapter(apiClient);

  afterEach(() => {
    mock.reset();
  });

  it('keys the cache by slug', () => {
    const options = getItemQueryOptions('longsword', '2014');
    expect(options.queryKey).toEqual(['items', 'detail', 'longsword', '2014']);
  });

  it('fetches the item from the API and returns the typed response', async () => {
    mock.onGet('/v1/items/iron-spike').reply(HttpStatus.OK, minimalResponse);
    const options = getItemQueryOptions('iron-spike', '2014');
    if (!options.queryFn) throw new Error('queryFn must be defined');
    const item = await options.queryFn({
      client: undefined as never,
      meta: undefined,
      queryKey: options.queryKey,
      signal: new AbortController().signal,
    });
    expect(item.slug).toBe('iron-spike');
    expect(item.content.name).toBe('Iron Spike');
    expect(item.itemCategory).toBe('adventuring-gear');
    expect(item.rarity).toBeNull();
  });
  it('asks the API for the requested edition', async () => {
    mock.onGet('/v1/items/iron-spike').reply(HttpStatus.OK, minimalResponse);
    const options = getItemQueryOptions('iron-spike', '2024');
    if (!options.queryFn) throw new Error('queryFn must be defined');
    await options.queryFn({
      client: undefined as never,
      meta: undefined,
      queryKey: options.queryKey,
      signal: new AbortController().signal,
    });
    expect(mock.history.get[0]?.params).toMatchObject({ edition: '2024' });
  });
});
