# @delve-moar/mcp

A read-only [Model Context Protocol](https://modelcontextprotocol.io) server
over the DelveMoar SRD catalog. It lets an assistant look up D&D 5e SRD
monsters, spells, and items through tool calls. It is a thin wrapper over the
public API: read-only, public SRD only, no auth.

## Tools

- `search_monsters` / `get_monster`
- `search_spells` / `get_spell`
- `search_items` / `get_item`

Searches take an optional name query plus the filters the API already exposes
(monster type and CR range, spell school and level range, item category and
rarity) and return summaries. The matching `get_*` tool returns a full entry by
slug. Every tool takes an optional `edition`: `2014` (SRD 5.1, the default) or
`2024` (SRD 5.2). The same slug can exist in both with different rules, and each
result says which edition it is from.

## Configuration

- `DELVE_MOAR_API_URL`: API base URL. Defaults to `https://api.delvemoar.com`.
  Point it at a local `task dev:api` (`http://localhost:8000`) to develop
  against your own data.
- `PORT`: HTTP transport port. Defaults to `8080`.
- `ALLOWED_HOSTS`: comma-separated host allowlist for the HTTP transport's
  DNS-rebinding protection. Defaults to `localhost,127.0.0.1`; set it to the
  public host in production.

## Running

Build first (`pnpm --filter @delve-moar/mcp build`), then:

- stdio (local assistants, e.g. `claude mcp add`): `node dist/stdio.js`
- Streamable HTTP (the deployed transport): `node dist/http.js`, which serves
  the MCP endpoint at `POST /mcp` and a health check at `GET /health`.

Smoke it with the MCP Inspector:

```
pnpm --filter @delve-moar/mcp build
npx @modelcontextprotocol/inspector node apps/mcp/dist/stdio.js
```

## Scope

Read-only by design. Tools touching private content (books, homebrew, campaigns)
are out of scope until there is an auth model for a non-browser client; the same
server grows those later.
