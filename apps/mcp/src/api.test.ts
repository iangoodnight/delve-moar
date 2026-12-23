import { HttpStatus } from '@goodnight-dev/http';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ApiError,
  CACHE_MAX_ENTRIES,
  cacheSize,
  clearCache,
  getMonster,
  listMonsters,
} from './api.js';

const QUERIES_PAST_THE_CAP = 200;

interface FetchCall {
  init: RequestInit | undefined;
  url: string;
}

function requireDefined<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value, got undefined');
  return value;
}

// a fetch that answers every request with the payload as JSON, at the status
// given, and records what it was asked for
function stubFetch(payload: unknown, status: HttpStatus = HttpStatus.OK) {
  const calls: FetchCall[] = [];
  const fetchMock = vi.fn<typeof fetch>(
    async (input: Request | string | URL, init?: RequestInit) => {
      calls.push({ init, url: urlOf(input) });
      await Promise.resolve();
      return Response.json(payload, {
        status,
        statusText: 'Status',
      });
    },
  );
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

function urlOf(input: Request | string | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

// a monster as the API sends one, whole, so its schema lets it through
const MONSTER = {
  challengeRating: '0',
  content: {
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
  },
  contentSource: {
    attribution: 'Wizards of the Coast LLC',
    dataProvider: '5e-bits/5e-database',
    dataProviderUrl: 'https://github.com/5e-bits/5e-database',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    type: 'srd',
  },
  edition: '2014',
  id: '3f1b7c0e-6d1a-4c55-9b55-2f7a3c7e9a01',
  monsterType: 'humanoid',
  name: 'Test Monster',
  slug: 'test-monster',
};

const emptyPage = {
  data: [],
  metadata: {
    // eslint-disable-next-line unicorn/no-null -- the api sends null for a page that is not there
    links: { next: null, prev: null },
    resultset: { count: 0, limit: 20, offset: 0 },
  },
};

afterEach(() => {
  clearCache();
  vi.unstubAllGlobals();
});

describe('listMonsters', () => {
  it('maps camelCase params onto the API query string', async () => {
    const calls = stubFetch(emptyPage);

    await listMonsters({
      crMax: 5,
      crMin: 1,
      limit: 10,
      search: 'goblin',
      type: 'humanoid',
    });

    expect(calls).toHaveLength(1);
    const url = new URL(requireDefined(calls[0]).url);
    expect(url.pathname).toBe('/v1/monsters');
    expect(url.searchParams.get('search')).toBe('goblin');
    expect(url.searchParams.get('type')).toBe('humanoid');
    expect(url.searchParams.get('cr_min')).toBe('1');
    expect(url.searchParams.get('cr_max')).toBe('5');
    expect(url.searchParams.get('limit')).toBe('10');
  });

  it('omits undefined params', async () => {
    const calls = stubFetch(emptyPage);

    await listMonsters({ search: 'goblin' });

    const url = new URL(requireDefined(calls[0]).url);
    expect(url.searchParams.has('type')).toBe(false);
    expect(url.searchParams.has('cr_min')).toBe(false);
    expect(url.searchParams.has('edition')).toBe(false);
  });

  it('passes the edition through', async () => {
    const calls = stubFetch(emptyPage);

    await listMonsters({ edition: '2024', search: 'goblin' });

    const url = new URL(requireDefined(calls[0]).url);
    expect(url.searchParams.get('edition')).toBe('2024');
  });

  it('caches identical requests', async () => {
    const calls = stubFetch(emptyPage);

    await listMonsters({ search: 'goblin' });
    await listMonsters({ search: 'goblin' });

    expect(calls).toHaveLength(1);
  });

  it('sends an Accept header', async () => {
    const calls = stubFetch(emptyPage);

    await listMonsters({});

    expect(requireDefined(calls[0]).init?.headers).toMatchObject({
      Accept: 'application/json',
    });
  });
});

describe('getMonster', () => {
  it('url-encodes the slug in the path', async () => {
    const calls = stubFetch(MONSTER);

    await getMonster('a b');

    expect(new URL(requireDefined(calls[0]).url).pathname).toBe(
      '/v1/monsters/a%20b',
    );
  });

  it('asks for the edition only when one is given', async () => {
    const calls = stubFetch(MONSTER);

    await getMonster('goblin');
    await getMonster('goblin-warrior', '2024');

    const [plain, edition] = calls.map((c) => new URL(c.url));
    expect(requireDefined(plain).searchParams.has('edition')).toBe(false);
    expect(requireDefined(edition).searchParams.get('edition')).toBe('2024');
  });

  it('throws the API error message on a non-ok response', async () => {
    stubFetch({ userMessage: 'Not found.' }, HttpStatus.NOT_FOUND);

    await expect(getMonster('nope')).rejects.toThrow('API 404: Not found.');
  });

  it('carries the upstream status on the error', async () => {
    stubFetch({ userMessage: 'Not found.' }, HttpStatus.NOT_FOUND);

    await expect(getMonster('nope')).rejects.toBeInstanceOf(ApiError);
    await expect(getMonster('nope')).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
    });
  });
});

describe('cache', () => {
  it('stays bounded no matter how many distinct queries run', async () => {
    stubFetch(emptyPage);

    await Promise.all(
      Array.from(
        { length: CACHE_MAX_ENTRIES + QUERIES_PAST_THE_CAP },
        async (_, index) => await listMonsters({ search: `q${String(index)}` }),
      ),
    );

    expect(cacheSize()).toBe(CACHE_MAX_ENTRIES);
  });
});
