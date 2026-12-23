import { HttpStatus } from '@goodnight-dev/http';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient } from '@/lib/api-client';
import { createTestQueryClient, requireQueryFunction } from '@/testing/setup';

import { getSpellQueryOptions } from '../get-spell';

const minimalContent = {
  castingTime: '1 action',
  components: ['V', 'M'],
  concentration: false,
  desc: [
    'You touch one object that is no larger than 10 feet in any dimension.',
  ],
  duration: '1 hour',
  level: 0,
  name: 'Light',
  range: 'Touch',
  school: { index: 'evocation', name: 'Evocation' },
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
  level: 'Cantrip',
  name: 'Light',
  school: 'evocation',
  slug: 'light',
};

describe('getSpellQueryOptions', () => {
  const mock = new MockAdapter(apiClient);

  afterEach(() => {
    mock.reset();
  });

  it('keys the cache by slug', () => {
    const options = getSpellQueryOptions('fireball', '2014');
    expect(options.queryKey).toStrictEqual([
      'spells',
      'detail',
      'fireball',
      '2014',
    ]);
  });

  it('fetches the spell from the API and returns the typed response', async () => {
    mock.onGet('/v1/spells/light').reply(HttpStatus.OK, minimalResponse);
    const options = getSpellQueryOptions('light', '2014');
    const spell = await requireQueryFunction(options.queryFn)({
      client: createTestQueryClient(),
      meta: undefined,
      queryKey: options.queryKey,
      signal: new AbortController().signal,
    });
    expect(spell.slug).toBe('light');
    expect(spell.content.name).toBe('Light');
    expect(spell.content.level).toBe(0);
    expect(spell.content.components).toStrictEqual(['V', 'M']);
  });

  it('asks the API for the requested edition', async () => {
    mock.onGet('/v1/spells/light').reply(HttpStatus.OK, minimalResponse);
    const options = getSpellQueryOptions('light', '2024');
    await requireQueryFunction(options.queryFn)({
      client: createTestQueryClient(),
      meta: undefined,
      queryKey: options.queryKey,
      signal: new AbortController().signal,
    });
    expect(mock.history.get[0]?.params).toMatchObject({ edition: '2024' });
  });
});
