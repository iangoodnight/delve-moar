import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import {
  getItem,
  getMonster,
  getSpell,
  listItems,
  listMonsters,
  listSpells,
} from './api.js';

interface PagedResult {
  metadata: { resultset: { count: number; offset: number; limit: number } };
  data: unknown[];
}

function jsonResult(value: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
  };
}

function listResult(list: PagedResult) {
  return jsonResult({
    total: list.metadata.resultset.count,
    offset: list.metadata.resultset.offset,
    limit: list.metadata.resultset.limit,
    results: list.data,
  });
}

const limit = z
  .number()
  .int()
  .min(1)
  .max(100)
  .optional()
  .describe('Page size, 1-100 (default 20).');
const offset = z
  .number()
  .int()
  .min(0)
  .optional()
  .describe('Number of results to skip, for paging.');

// Each tool maps onto one public SRD endpoint. Searches return summaries; the
// matching get_* tool returns the full entry by slug.
export function registerTools(server: McpServer): void {
  server.registerTool(
    'search_monsters',
    {
      title: 'Search monsters',
      description:
        'Search the D&D 5e SRD monsters by name or type, with an optional challenge-rating range. Returns summaries (name, slug, type, CR). Call get_monster with a slug for the full stat block.',
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe('Substring match on monster name and type.'),
        type: z
          .string()
          .optional()
          .describe("Exact monster type, e.g. 'dragon' or 'undead'."),
        crMin: z
          .number()
          .min(0)
          .optional()
          .describe('Inclusive minimum challenge rating.'),
        crMax: z
          .number()
          .min(0)
          .optional()
          .describe('Inclusive maximum challenge rating.'),
        limit,
        offset,
      },
    },
    async (args) =>
      listResult(
        await listMonsters({
          search: args.query,
          type: args.type,
          crMin: args.crMin,
          crMax: args.crMax,
          limit: args.limit,
          offset: args.offset,
        }),
      ),
  );

  server.registerTool(
    'get_monster',
    {
      title: 'Get a monster',
      description:
        'Fetch a single SRD monster by its slug (e.g. "goblin"), including the full stat block.',
      inputSchema: {
        slug: z.string().describe('The monster slug, e.g. "goblin".'),
      },
    },
    async (args) => jsonResult(await getMonster(args.slug)),
  );

  server.registerTool(
    'search_spells',
    {
      title: 'Search spells',
      description:
        'Search the D&D 5e SRD spells by name, with optional school and level range. Returns summaries (name, slug, level, school). Call get_spell with a slug for the full description.',
      inputSchema: {
        query: z.string().optional().describe('Substring match on spell name.'),
        school: z
          .string()
          .optional()
          .describe("Exact school of magic, e.g. 'evocation'."),
        levelMin: z
          .number()
          .int()
          .min(0)
          .max(9)
          .optional()
          .describe('Inclusive minimum spell level, 0-9 (0 is a cantrip).'),
        levelMax: z
          .number()
          .int()
          .min(0)
          .max(9)
          .optional()
          .describe('Inclusive maximum spell level, 0-9.'),
        limit,
        offset,
      },
    },
    async (args) =>
      listResult(
        await listSpells({
          search: args.query,
          school: args.school,
          levelMin: args.levelMin,
          levelMax: args.levelMax,
          limit: args.limit,
          offset: args.offset,
        }),
      ),
  );

  server.registerTool(
    'get_spell',
    {
      title: 'Get a spell',
      description:
        'Fetch a single SRD spell by its slug (e.g. "fireball"), including the full description.',
      inputSchema: {
        slug: z.string().describe('The spell slug, e.g. "fireball".'),
      },
    },
    async (args) => jsonResult(await getSpell(args.slug)),
  );

  server.registerTool(
    'search_items',
    {
      title: 'Search items',
      description:
        'Search the D&D 5e SRD items and equipment by name, with optional category and rarity. Returns summaries (name, slug, category, rarity). Call get_item with a slug for the full entry.',
      inputSchema: {
        query: z.string().optional().describe('Substring match on item name.'),
        category: z
          .string()
          .optional()
          .describe("Exact item category, e.g. 'weapon' or 'potion'."),
        rarity: z
          .string()
          .optional()
          .describe(
            "Exact rarity, e.g. 'rare'. Use 'none' for mundane items with no rarity.",
          ),
        limit,
        offset,
      },
    },
    async (args) =>
      listResult(
        await listItems({
          search: args.query,
          category: args.category,
          rarity: args.rarity,
          limit: args.limit,
          offset: args.offset,
        }),
      ),
  );

  server.registerTool(
    'get_item',
    {
      title: 'Get an item',
      description:
        'Fetch a single SRD item by its slug (e.g. "longsword"), including the full entry.',
      inputSchema: {
        slug: z.string().describe('The item slug, e.g. "longsword".'),
      },
    },
    async (args) => jsonResult(await getItem(args.slug)),
  );
}
