import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ApiError,
  CACHE_MAX_ENTRIES,
  cacheSize,
  clearCache,
  getMonster,
  listMonsters,
} from './api.js';

interface FetchCall {
  url: string;
  init: RequestInit | undefined;
}

function urlOf(input: string | URL | Request): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function requireDefined<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value, got undefined');
  return value;
}

function stubFetch(payload: unknown, ok = true, status = 200) {
  const calls: FetchCall[] = [];
  const fn = vi.fn((input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: urlOf(input), init });
    return Promise.resolve({
      ok,
      status,
      statusText: 'Status',
      json: () => Promise.resolve(payload),
    } as unknown as Response);
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

const emptyPage = {
  metadata: {
    resultset: { count: 0, offset: 0, limit: 20 },
    links: { prev: null, next: null },
  },
  data: [],
};

afterEach(() => {
  clearCache();
  vi.unstubAllGlobals();
});

describe('listMonsters', () => {
  it('maps camelCase params onto the API query string', async () => {
    const calls = stubFetch(emptyPage);

    await listMonsters({
      search: 'goblin',
      type: 'humanoid',
      crMin: 1,
      crMax: 5,
      limit: 10,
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

    await listMonsters({ search: 'goblin', edition: '2024' });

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
    const calls = stubFetch({ slug: 'a b' });

    await getMonster('a b');

    expect(new URL(requireDefined(calls[0]).url).pathname).toBe(
      '/v1/monsters/a%20b',
    );
  });

  it('asks for the edition only when one is given', async () => {
    const calls = stubFetch({ slug: 'goblin-warrior' });

    await getMonster('goblin');
    await getMonster('goblin-warrior', '2024');

    const [plain, edition] = calls.map((c) => new URL(c.url));
    expect(requireDefined(plain).searchParams.has('edition')).toBe(false);
    expect(requireDefined(edition).searchParams.get('edition')).toBe('2024');
  });

  it('throws the API error message on a non-ok response', async () => {
    stubFetch({ userMessage: 'Not found.' }, false, 404);

    await expect(getMonster('nope')).rejects.toThrow('API 404: Not found.');
  });

  it('carries the upstream status on the error', async () => {
    stubFetch({ userMessage: 'Not found.' }, false, 404);

    await expect(getMonster('nope')).rejects.toBeInstanceOf(ApiError);
    await expect(getMonster('nope')).rejects.toMatchObject({ status: 404 });
  });
});

describe('cache', () => {
  it('stays bounded no matter how many distinct queries run', async () => {
    stubFetch(emptyPage);

    for (let i = 0; i < CACHE_MAX_ENTRIES + 200; i++) {
      await listMonsters({ search: `q${String(i)}` });
    }

    expect(cacheSize()).toBe(CACHE_MAX_ENTRIES);
  });
});
