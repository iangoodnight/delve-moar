import { HttpStatus } from '@goodnight-dev/http';
import MockAdapter from 'axios-mock-adapter';
import { afterEach, describe, expect, it } from 'vitest';

import { apiClient } from '@/lib/api-client';
import { createTestQueryClient, requireQueryFunction } from '@/testing/setup';

import { getMonsterQueryOptions } from '../get-monster';

const minimalContent = {
  actions: [],
  alignment: 'neutral',
  armorClass: [{ type: 'natural', value: 12 }],
  challengeRating: 0,
  charisma: 10,
  conditionImmunities: [],
  constitution: 10,
  damageImmunities: [],
  damageResistances: [],
  damageVulnerabilities: [],
  dexterity: 10,
  hitDice: '1d8',
  hitPoints: 10,
  intelligence: 10,
  languages: 'Common',
  name: 'Test Monster',
  proficiencies: [],
  senses: { passivePerception: 10 },
  size: 'Medium',
  specialAbilities: [],
  speed: { walk: '30 ft.' },
  strength: 10,
  type: 'humanoid',
  wisdom: 10,
  xp: 0,
};

const minimalResponse = {
  challengeRating: '0',
  content: minimalContent,
  contentSource: {
    attribution: 'Wizards of the Coast LLC',
    dataProvider: '5e-bits/5e-database',
    dataProviderUrl: 'https://github.com/5e-bits/5e-database',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    type: 'srd',
  },
  monsterType: 'humanoid',
  name: 'Test Monster',
  slug: 'test-monster',
};

describe('getMonsterQueryOptions', () => {
  const mock = new MockAdapter(apiClient);

  afterEach(() => {
    mock.reset();
  });

  it('keys the cache by slug', () => {
    const options = getMonsterQueryOptions('adult-red-dragon', '2014');
    expect(options.queryKey).toStrictEqual([
      'monsters',
      'detail',
      'adult-red-dragon',
      '2014',
    ]);
  });

  it('fetches the monster from the API and returns the typed response', async () => {
    mock
      .onGet('/v1/monsters/test-monster')
      .reply(HttpStatus.OK, minimalResponse);
    const options = getMonsterQueryOptions('test-monster', '2014');
    const monster = await requireQueryFunction(options.queryFn)({
      client: createTestQueryClient(),
      meta: undefined,
      queryKey: options.queryKey,
      signal: new AbortController().signal,
    });
    expect(monster.slug).toBe('test-monster');
    expect(monster.content.name).toBe('Test Monster');
    expect(monster.content.armorClass).toStrictEqual(minimalContent.armorClass);
  });

  it('asks the API for the requested edition', async () => {
    mock
      .onGet('/v1/monsters/test-monster')
      .reply(HttpStatus.OK, minimalResponse);
    const options = getMonsterQueryOptions('test-monster', '2024');
    await requireQueryFunction(options.queryFn)({
      client: createTestQueryClient(),
      meta: undefined,
      queryKey: options.queryKey,
      signal: new AbortController().signal,
    });
    expect(mock.history.get[0]?.params).toMatchObject({ edition: '2024' });
  });
});
