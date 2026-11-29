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

// `| undefined` on each optional field is deliberate: exactOptionalPropertyTypes
// otherwise rejects passing a possibly-undefined value through from a tool arg.
export interface ListParams {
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

interface CacheEntry {
  at: number;
  body: unknown;
}

// Shields the upstream API: every MCP->API call comes from this server's single
// IP, which the API rate-limits, so caching the static SRD lookups keeps the
// server from becoming an amplifier.
const cache = new Map<string, CacheEntry>();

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

async function errorFrom(response: Response): Promise<Error> {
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
  return new Error(`API ${String(response.status)}: ${detail}`);
}

async function getJson<T>(
  path: string,
  query: Record<string, QueryValue>,
): Promise<T> {
  const key = buildUrl(path, query);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.body as T;

  const response = await fetch(key, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw await errorFrom(response);

  const body: unknown = await response.json();
  cache.set(key, { at: Date.now(), body });
  return body as T;
}

export function listMonsters(params: MonsterListParams): Promise<MonsterList> {
  return getJson('/v1/monsters', {
    search: params.search,
    type: params.type,
    cr_min: params.crMin,
    cr_max: params.crMax,
    limit: params.limit,
    offset: params.offset,
  });
}

export function getMonster(slug: string): Promise<MonsterDetail> {
  return getJson(`/v1/monsters/${encodeURIComponent(slug)}`, {});
}

export function listSpells(params: SpellListParams): Promise<SpellList> {
  return getJson('/v1/spells', {
    search: params.search,
    school: params.school,
    level_min: params.levelMin,
    level_max: params.levelMax,
    limit: params.limit,
    offset: params.offset,
  });
}

export function getSpell(slug: string): Promise<SpellDetail> {
  return getJson(`/v1/spells/${encodeURIComponent(slug)}`, {});
}

export function listItems(params: ItemListParams): Promise<ItemList> {
  return getJson('/v1/items', {
    search: params.search,
    item_category: params.category,
    rarity: params.rarity,
    limit: params.limit,
    offset: params.offset,
  });
}

export function getItem(slug: string): Promise<ItemDetail> {
  return getJson(`/v1/items/${encodeURIComponent(slug)}`, {});
}

// Test seam.
export function clearCache(): void {
  cache.clear();
}
