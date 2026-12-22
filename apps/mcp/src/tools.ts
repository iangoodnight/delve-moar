import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';

import {
  getItem,
  getMonster,
  getSpell,
  listItems,
  listMonsters,
  listSpells,
} from './api.js';
import { captureError } from './monitoring.js';

const JSON_INDENT = 2;
// the API's own cap
const MAX_PAGE_SIZE = 100;
const MAX_SPELL_LEVEL = 9;

interface PagedResult {
  readonly data: readonly unknown[];
  readonly metadata: {
    readonly resultset: {
      readonly count: number;
      readonly limit: number;
      readonly offset: number;
    };
  };
}

function jsonResult(value: unknown) {
  return {
    content: [
      { text: JSON.stringify(value, null, JSON_INDENT), type: 'text' as const },
    ],
  };
}

function listResult(list: PagedResult) {
  /* eslint-disable perfectionist/sort-objects -- this is the tool's output in
     the order a client reads it: the totals before a long list of results */
  return jsonResult({
    total: list.metadata.resultset.count,
    offset: list.metadata.resultset.offset,
    limit: list.metadata.resultset.limit,
    results: list.data,
  });
  /* eslint-enable perfectionist/sort-objects -- end of the output's order */
}

// the SDK turns the rethrow into an isError result for the caller
function reported<Args>(
  tool: string,
  handler: (args: Args) => Promise<CallToolResult>,
): (args: Args) => Promise<CallToolResult> {
  return async (args) => {
    try {
      return await handler(args);
    } catch (error) {
      captureError(error, tool);
      throw error;
    }
  };
}

const limit = z
  .number()
  .int()
  .min(1)
  .max(MAX_PAGE_SIZE)
  .optional()
  .describe('Page size, 1-100 (default 20).');
const offset = z
  .number()
  .int()
  .min(0)
  .optional()
  .describe('Number of results to skip, for paging.');
const edition = z
  .enum(['2014', '2024'])
  .optional()
  .describe(
    "SRD edition: '2014' (SRD 5.1, the default) or '2024' (SRD 5.2). The same slug can exist in both with different rules.",
  );

// Each tool maps onto one public SRD endpoint. Searches return summaries; the
// matching get_* tool returns the full entry by slug.
export function registerTools(server: McpServer): void {
  server.registerTool(
    'search_monsters',
    {
      description:
        'Search the D&D 5e SRD monsters of one edition (2014 by default) by name or type, with an optional challenge-rating range. Returns summaries (name, slug, edition, type, CR). Call get_monster with a slug and the same edition for the full stat block.',
      inputSchema: {
        crMax: z
          .number()
          .min(0)
          .optional()
          .describe('Inclusive maximum challenge rating.'),
        crMin: z
          .number()
          .min(0)
          .optional()
          .describe('Inclusive minimum challenge rating.'),
        edition,
        limit,
        offset,
        query: z
          .string()
          .optional()
          .describe('Substring match on monster name and type.'),
        type: z
          .string()
          .optional()
          .describe("Exact monster type, e.g. 'dragon' or 'undead'."),
      },
      title: 'Search monsters',
    },
    reported('search_monsters', async (args) =>
      listResult(
        await listMonsters({
          crMax: args.crMax,
          crMin: args.crMin,
          edition: args.edition,
          limit: args.limit,
          offset: args.offset,
          search: args.query,
          type: args.type,
        }),
      ),
    ),
  );

  server.registerTool(
    'get_monster',
    {
      description:
        'Fetch a single SRD monster by its slug (e.g. "goblin"), including the full stat block.',
      inputSchema: {
        edition,
        slug: z.string().describe('The monster slug, e.g. "goblin".'),
      },
      title: 'Get a monster',
    },
    reported('get_monster', async (args) =>
      jsonResult(await getMonster(args.slug, args.edition)),
    ),
  );

  server.registerTool(
    'search_spells',
    {
      description:
        'Search the D&D 5e SRD spells of one edition (2014 by default) by name, with optional school and level range. Returns summaries (name, slug, edition, level, school). Call get_spell with a slug and the same edition for the full description.',
      inputSchema: {
        edition,
        levelMax: z
          .number()
          .int()
          .min(0)
          .max(MAX_SPELL_LEVEL)
          .optional()
          .describe('Inclusive maximum spell level, 0-9.'),
        levelMin: z
          .number()
          .int()
          .min(0)
          .max(MAX_SPELL_LEVEL)
          .optional()
          .describe('Inclusive minimum spell level, 0-9 (0 is a cantrip).'),
        limit,
        offset,
        query: z.string().optional().describe('Substring match on spell name.'),
        school: z
          .string()
          .optional()
          .describe("Exact school of magic, e.g. 'evocation'."),
      },
      title: 'Search spells',
    },
    reported('search_spells', async (args) =>
      listResult(
        await listSpells({
          edition: args.edition,
          levelMax: args.levelMax,
          levelMin: args.levelMin,
          limit: args.limit,
          offset: args.offset,
          school: args.school,
          search: args.query,
        }),
      ),
    ),
  );

  server.registerTool(
    'get_spell',
    {
      description:
        'Fetch a single SRD spell by its slug (e.g. "fireball"), including the full description.',
      inputSchema: {
        edition,
        slug: z.string().describe('The spell slug, e.g. "fireball".'),
      },
      title: 'Get a spell',
    },
    reported('get_spell', async (args) =>
      jsonResult(await getSpell(args.slug, args.edition)),
    ),
  );

  server.registerTool(
    'search_items',
    {
      description:
        'Search the D&D 5e SRD items and equipment of one edition (2014 by default) by name, with optional category and rarity. Returns summaries (name, slug, edition, category, rarity). Call get_item with a slug and the same edition for the full entry.',
      inputSchema: {
        category: z
          .string()
          .optional()
          .describe("Exact item category, e.g. 'weapon' or 'potion'."),
        edition,
        limit,
        offset,
        query: z.string().optional().describe('Substring match on item name.'),
        rarity: z
          .string()
          .optional()
          .describe(
            "Exact rarity, e.g. 'rare'. Use 'none' for mundane items with no rarity.",
          ),
      },
      title: 'Search items',
    },
    reported('search_items', async (args) =>
      listResult(
        await listItems({
          category: args.category,
          edition: args.edition,
          limit: args.limit,
          offset: args.offset,
          rarity: args.rarity,
          search: args.query,
        }),
      ),
    ),
  );

  server.registerTool(
    'get_item',
    {
      description:
        'Fetch a single SRD item by its slug (e.g. "longsword"), including the full entry.',
      inputSchema: {
        edition,
        slug: z.string().describe('The item slug, e.g. "longsword".'),
      },
      title: 'Get an item',
    },
    reported('get_item', async (args) =>
      jsonResult(await getItem(args.slug, args.edition)),
    ),
  );
}
