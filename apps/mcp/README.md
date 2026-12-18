# @delve-moar/mcp

A read-only [Model Context Protocol](https://modelcontextprotocol.io)
server over the DelveMoar SRD catalog. It lets an assistant look up
D&D 5e SRD monsters, spells, and items through tool calls. It is a
thin wrapper over the public API: read-only, public SRD only, no auth.

## Tools

- `search_monsters` / `get_monster`
- `search_spells` / `get_spell`
- `search_items` / `get_item`

Searches take an optional name query plus the filters the API already
exposes (monster type and CR range, spell school and level range, item
category and rarity) and return summaries. The matching `get_*` tool
returns a full entry by slug. Every tool takes an optional `edition`:
`2014` (SRD 5.1, the default) or `2024` (SRD 5.2). The same slug can
exist in both with different rules, and each result says which edition
it is from.

## Configuration

- `DELVE_MOAR_API_URL`: API base URL. Defaults to
  `https://api.delvemoar.com`. The local stack points it at your own
  API: `http://api:8000` inside compose, and
  `http://localhost:$API_PORT` for `task dev:mcp`.
- `PORT`: HTTP transport port. Defaults to `8080`. The local stack
  publishes it on the host as `MCP_PORT` (also `8080` by default).
- `ALLOWED_HOSTS`: comma-separated hostname allowlist for the HTTP
  transport's DNS-rebinding protection. Hostnames only, since the
  check ignores the port. Defaults to `localhost,127.0.0.1,[::1]`,
  which covers local runs on any port; set it to the public host in
  production.
- `SENTRY_DSN`: turns on error tracking for the HTTP transport. Unset
  or empty (the default), the server never loads the Sentry SDK and
  sends nothing; the stdio transport never reports. Events carry the
  error and the tool name, never the request body, tool arguments,
  headers, or the caller's IP. See the
  [monitoring runbook](../../docs/runbooks/monitoring.md).
- `SENTRY_ENVIRONMENT`: the environment tag on those events. Defaults
  to `production`.

## Running

With the local stack (see
[Local development](../../docs/recipes/local-development.md#mcp-server)):

- `task dev` or `task up` runs the Streamable HTTP transport at
  `http://localhost:8080/mcp` against the compose API, and recompiles
  and restarts on changes under `src/`.
- `task dev:mcp` runs the same watch loop on the host, against a
  running `task dev:api`. It is `pnpm dev` with the local env filled
  in.

Standalone, build first (`pnpm --filter @delve-moar/mcp build`), then:

- stdio (local assistants, e.g. `claude mcp add`):
  `node dist/stdio.js`
- Streamable HTTP (the deployed transport): `node dist/http.js`, which
  serves the MCP endpoint at `POST /mcp` and a health check at
  `GET /health`.

Smoke the HTTP transport with curl:

```bash
curl -s localhost:8080/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Or with the MCP Inspector over stdio:

```bash
pnpm --filter @delve-moar/mcp build
npx @modelcontextprotocol/inspector node apps/mcp/dist/stdio.js
```

## Scope

Read-only by design. Tools touching private content (books, homebrew,
campaigns) are out of scope until there is an auth model for a
non-browser client; the same server grows those later.
