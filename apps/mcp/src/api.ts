import type { components } from '@delvemoar/api-types';
import {
  errorResponseSchema,
  itemDetailSchema,
  monsterDetailSchema,
  paginatedResultsetItemSummarySchema,
  paginatedResultsetMonsterSummarySchema,
  paginatedResultsetSpellSummarySchema,
  spellDetailSchema,
} from '@delvemoar/api-types/zod';
import type { ReadonlyDeep } from '@goodnight-dev/types';
import type * as z from 'zod';

export type Edition = NonNullable<
  components['schemas']['MonsterSummary']['edition']
>;

// `| undefined` on each optional field is deliberate: exactOptionalPropertyTypes
// otherwise rejects passing a possibly-undefined value through from a tool arg.
export interface ItemListParams extends ListParams {
  readonly category?: string | undefined;
  readonly rarity?: string | undefined;
}
export interface ListParams {
  readonly edition?: Edition | undefined;
  readonly limit?: number | undefined;
  readonly offset?: number | undefined;
  readonly search?: string | undefined;
}
export interface MonsterListParams extends ListParams {
  readonly crMax?: number | undefined;
  readonly crMin?: number | undefined;
  readonly type?: string | undefined;
}
export interface SpellListParams extends ListParams {
  readonly levelMax?: number | undefined;
  readonly levelMin?: number | undefined;
  readonly school?: string | undefined;
}

// response shapes are what the API's generated schemas let through, so the
// client never drifts from the contract the web app consumes. zod infers them
// mutable, so they're made read-only all the way down
type ItemDetail = ReadonlyDeep<z.infer<typeof itemDetailSchema>>;
type ItemList = ReadonlyDeep<
  z.infer<typeof paginatedResultsetItemSummarySchema>
>;
type MonsterDetail = ReadonlyDeep<z.infer<typeof monsterDetailSchema>>;
type MonsterList = ReadonlyDeep<
  z.infer<typeof paginatedResultsetMonsterSummarySchema>
>;
type SpellDetail = ReadonlyDeep<z.infer<typeof spellDetailSchema>>;
type SpellList = ReadonlyDeep<
  z.infer<typeof paginatedResultsetSpellSummarySchema>
>;

const DEFAULT_BASE_URL = 'https://api.delvemoar.com';
const MS_PER_HOUR = 3_600_000;
const CACHE_TTL_MS = MS_PER_HOUR; // SRD content is static; an hour is plenty.
export const CACHE_MAX_ENTRIES = 2_000; // hard cap so the cache can't grow forever.

interface CacheEntry {
  readonly at: number;
  readonly body: unknown;
}

// The public SRD read endpoints are unauthenticated and not rate-limited, so
// this just cuts redundant load on them (and the DB behind them). A bounded LRU:
// an insertion-ordered Map, oldest evicted past CACHE_MAX_ENTRIES, entries also
// expiring after the TTL. Without the cap an unbounded set of distinct search
// queries would leak memory for the process lifetime.
const cache = new Map<string, CacheEntry>();

// the two messages an error body may carry, whatever else it holds
const ERROR_MESSAGES = errorResponseSchema
  .pick({ developerMessage: true, userMessage: true })
  .partial();

type QueryValue = number | string | undefined;

export class ApiError extends Error {
  readonly status: number;

  constructor(
    message: string,
    options: ErrorOptions & { readonly status: number },
  ) {
    super(message, options);
    this.name = 'ApiError';
    this.status = options.status;
  }
}

// Test seams.
export function cacheSize(): number {
  return cache.size;
}

export function clearCache(): void {
  cache.clear();
}

export async function getItem(
  slug: string,
  edition?: Edition,
): Promise<ItemDetail> {
  return await getJson(
    `/v1/items/${encodeURIComponent(slug)}`,
    { edition },
    itemDetailSchema,
  );
}

export async function getMonster(
  slug: string,
  edition?: Edition,
): Promise<MonsterDetail> {
  return await getJson(
    `/v1/monsters/${encodeURIComponent(slug)}`,
    { edition },
    monsterDetailSchema,
  );
}

export async function getSpell(
  slug: string,
  edition?: Edition,
): Promise<SpellDetail> {
  return await getJson(
    `/v1/spells/${encodeURIComponent(slug)}`,
    { edition },
    spellDetailSchema,
  );
}

export async function listItems(params: ItemListParams): Promise<ItemList> {
  return await getJson(
    '/v1/items',
    {
      edition: params.edition,
      item_category: params.category,
      limit: params.limit,
      offset: params.offset,
      rarity: params.rarity,
      search: params.search,
    },
    paginatedResultsetItemSummarySchema,
  );
}

export async function listMonsters(
  params: MonsterListParams,
): Promise<MonsterList> {
  return await getJson(
    '/v1/monsters',
    {
      cr_max: params.crMax,
      cr_min: params.crMin,
      edition: params.edition,
      limit: params.limit,
      offset: params.offset,
      search: params.search,
      type: params.type,
    },
    paginatedResultsetMonsterSummarySchema,
  );
}

export async function listSpells(params: SpellListParams): Promise<SpellList> {
  return await getJson(
    '/v1/spells',
    {
      edition: params.edition,
      level_max: params.levelMax,
      level_min: params.levelMin,
      limit: params.limit,
      offset: params.offset,
      school: params.school,
      search: params.search,
    },
    paginatedResultsetSpellSummarySchema,
  );
}

function baseUrl(): string {
  return process.env['DELVEMOAR_API_URL'] ?? DEFAULT_BASE_URL;
}

function buildUrl(
  path: string,
  query: Readonly<Record<string, QueryValue>>,
): string {
  const url = new URL(path, baseUrl());
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }
  return url.href;
}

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

// the error body's message for people, then the one for developers, then the
// status text
async function errorDetail(response: Response): Promise<string> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    // non-JSON error body; keep the status text
    return response.statusText;
  }
  const messages = ERROR_MESSAGES.safeParse(body);
  if (!messages.success) return response.statusText;
  const { developerMessage, userMessage } = messages.data;
  return userMessage !== undefined && userMessage.length > 0
    ? userMessage
    : (developerMessage ?? response.statusText);
}

async function errorFrom(response: Response): Promise<ApiError> {
  const detail = await errorDetail(response);
  return new ApiError(`API ${String(response.status)}: ${detail}`, {
    status: response.status,
  });
}

// a body is checked against the API's own schema before anything reads it, so
// an API that drifted fails here rather than answering a client wrongly
async function getJson<T>(
  path: string,
  query: Readonly<Record<string, QueryValue>>,
  schema: z.ZodType<T>,
): Promise<T> {
  const key = buildUrl(path, query);
  const cached = cacheGet(key);
  if (cached !== undefined) return schema.parse(cached);

  const response = await fetch(key, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw await errorFrom(response);

  const body = schema.parse(await response.json());
  cacheSet(key, body);
  return body;
}
