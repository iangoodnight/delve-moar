import type { components } from '@delve-moar/api-types';

// Response shapes come straight from the generated OpenAPI types, so the client
// never drifts from the contract the web app and CLI consume.
type MonsterList = components['schemas']['PaginatedResultset_MonsterSummary_'];
type SpellList = components['schemas']['PaginatedResultset_SpellSummary_'];
type ItemList = components['schemas']['PaginatedResultset_ItemSummary_'];
type MonsterDetail = components['schemas']['MonsterDetail'];
type SpellDetail = components['schemas']['SpellDetail'];
type ItemDetail = components['schemas']['ItemDetail'];
type ErrorResponse = components['schemas']['ErrorResponse'];

export type Edition = NonNullable<
  components['schemas']['MonsterSummary']['edition']
>;

// `| undefined` on each optional field is deliberate: exactOptionalPropertyTypes
// otherwise rejects passing a possibly-undefined value through from a tool arg.
export interface ListParams {
  edition?: Edition | undefined;
  search?: string | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
}
export interface MonsterListParams extends ListParams {
  type?: string | undefined;
  crMin?: number | undefined;
  crMax?: number | undefined;
}
export interface SpellListParams extends ListParams {
  school?: string | undefined;
  levelMin?: number | undefined;
  levelMax?: number | undefined;
}
export interface ItemListParams extends ListParams {
  category?: string | undefined;
  rarity?: string | undefined;
}

const DEFAULT_BASE_URL = 'https://api.delvemoar.com';
const CACHE_TTL_MS = 60 * 60 * 1_000; // SRD content is static; an hour is plenty.
export const CACHE_MAX_ENTRIES = 2_000; // hard cap so the cache can't grow forever.

interface CacheEntry {
  at: number;
  body: unknown;
}

// The public SRD read endpoints are unauthenticated and not rate-limited, so
// this just cuts redundant load on them (and the DB behind them). A bounded LRU:
// an insertion-ordered Map, oldest evicted past CACHE_MAX_ENTRIES, entries also
// expiring after the TTL. Without the cap an unbounded set of distinct search
// queries would leak memory for the process lifetime.
const cache = new Map<string, CacheEntry>();

function cacheGet(key: string): unknown {
  const hit = cache.get(key);
  if (hit === undefined) return undefined;
  if (Date.now() - hit.at >= CACHE_TTL_MS) {
    cache.delete(key);
    return undefined;
  }
  // Re-insert so this key becomes most-recently used.
  cache.delete(key);
  cache.set(key, hit);
  return hit.body;
}

function cacheSet(key: string, body: unknown): void {
  cache.delete(key);
  cache.set(key, { at: Date.now(), body });
  while (cache.size > CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function baseUrl(): string {
  return process.env['DELVE_MOAR_API_URL'] ?? DEFAULT_BASE_URL;
}

type QueryValue = string | number | undefined;

function buildUrl(path: string, query: Record<string, QueryValue>): string {
  const url = new URL(path, baseUrl());
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url.toString();
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function errorFrom(response: Response): Promise<ApiError> {
  let detail = response.statusText;
  try {
    const raw: unknown = await response.json();
    const body = raw as Partial<ErrorResponse>;
    if (typeof body.userMessage === 'string' && body.userMessage.length > 0) {
      detail = body.userMessage;
    } else if (typeof body.developerMessage === 'string') {
      detail = body.developerMessage;
    }
  } catch {
    // non-JSON error body; keep the status text
  }
  return new ApiError(
    response.status,
    `API ${String(response.status)}: ${detail}`,
  );
}

async function getJson<T>(
  path: string,
  query: Record<string, QueryValue>,
): Promise<T> {
  const key = buildUrl(path, query);
  const cached = cacheGet(key);
  if (cached !== undefined) return cached as T;

  const response = await fetch(key, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw await errorFrom(response);

  const body: unknown = await response.json();
  cacheSet(key, body);
  return body as T;
}

export function listMonsters(params: MonsterListParams): Promise<MonsterList> {
  return getJson('/v1/monsters', {
    edition: params.edition,
    search: params.search,
    type: params.type,
    cr_min: params.crMin,
    cr_max: params.crMax,
    limit: params.limit,
    offset: params.offset,
  });
}

export function getMonster(
  slug: string,
  edition?: Edition,
): Promise<MonsterDetail> {
  return getJson(`/v1/monsters/${encodeURIComponent(slug)}`, { edition });
}

export function listSpells(params: SpellListParams): Promise<SpellList> {
  return getJson('/v1/spells', {
    edition: params.edition,
    search: params.search,
    school: params.school,
    level_min: params.levelMin,
    level_max: params.levelMax,
    limit: params.limit,
    offset: params.offset,
  });
}

export function getSpell(
  slug: string,
  edition?: Edition,
): Promise<SpellDetail> {
  return getJson(`/v1/spells/${encodeURIComponent(slug)}`, { edition });
}

export function listItems(params: ItemListParams): Promise<ItemList> {
  return getJson('/v1/items', {
    edition: params.edition,
    search: params.search,
    item_category: params.category,
    rarity: params.rarity,
    limit: params.limit,
    offset: params.offset,
  });
}

export function getItem(slug: string, edition?: Edition): Promise<ItemDetail> {
  return getJson(`/v1/items/${encodeURIComponent(slug)}`, { edition });
}

// Test seams.
export function clearCache(): void {
  cache.clear();
}

export function cacheSize(): number {
  return cache.size;
}
