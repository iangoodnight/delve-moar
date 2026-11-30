import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient } from '@/lib/api-client';

import { getSpellQueryOptions } from '../get-spell';

const minimalContent = {
  name: 'Light',
  level: 0,
  school: { index: 'evocation', name: 'Evocation' },
  castingTime: '1 action',
  range: 'Touch',
  components: ['V', 'M'],
  duration: '1 hour',
  concentration: false,
  desc: [
    'You touch one object that is no larger than 10 feet in any dimension.',
  ],
};

const minimalResponse = {
  slug: 'light',
  name: 'Light',
  level: 'Cantrip',
  school: 'evocation',
  content: minimalContent,
  contentSource: {
    type: 'srd',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    attribution: 'Wizards of the Coast LLC',
    dataProvider: '5e-bits/5e-database',
    dataProviderUrl: 'https://github.com/5e-bits/5e-database',
  },
};

describe('getSpellQueryOptions', () => {
  const mock = new MockAdapter(apiClient);

  afterEach(() => {
    mock.reset();
  });

  it('keys the cache by slug', () => {
    const opts = getSpellQueryOptions('fireball', '2014');
    expect(opts.queryKey).toEqual(['spells', 'detail', 'fireball', '2014']);
  });

  it('fetches the spell from the API and returns the typed response', async () => {
    mock.onGet('/v1/spells/light').reply(200, minimalResponse);
    const opts = getSpellQueryOptions('light', '2014');
    if (!opts.queryFn) throw new Error('queryFn must be defined');
    const spell = await opts.queryFn({
      queryKey: opts.queryKey,
      signal: new AbortController().signal,
      meta: undefined,
      client: undefined as never,
    });
    expect(spell.slug).toBe('light');
    expect(spell.content.name).toBe('Light');
    expect(spell.content.level).toBe(0);
    expect(spell.content.components).toEqual(['V', 'M']);
  });
  it('asks the API for the requested edition', async () => {
    mock.onGet('/v1/spells/light').reply(200, minimalResponse);
    const opts = getSpellQueryOptions('light', '2024');
    if (!opts.queryFn) throw new Error('queryFn must be defined');
    await opts.queryFn({
      queryKey: opts.queryKey,
      signal: new AbortController().signal,
      meta: undefined,
      client: undefined as never,
    });
    expect(mock.history.get[0]?.params).toMatchObject({ edition: '2024' });
  });
});
