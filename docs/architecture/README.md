# Architecture overview

DelveMoar is three apps in one monorepo, bound together by a single
OpenAPI contract. This document is the high-level map. Each section
below links to a deeper doc.

## The apps

```mermaid
graph TB
    subgraph Clients
        web["apps/web<br/>Vite + React 19<br/>TanStack Query"]
        mcp["apps/mcp<br/>MCP server<br/>TypeScript, read-only"]
    end

    subgraph Server
        api["apps/api<br/>FastAPI + SQLAlchemy<br/>asyncpg"]
        db[("PostgreSQL 17")]
    end

    subgraph Shared
        types["packages/api-types<br/>Generated TypeScript<br/>(openapi-typescript)"]
    end

    web -- HTTP --> api
    mcp -- HTTP --> api
    api --> db

    api ---> types["openapi.json"]
    web --> types
    mcp --> types
```

| App     | Path        | Stack                                                      | Audience                  |
| ------- | ----------- | ---------------------------------------------------------- | ------------------------- |
| **api** | `apps/api/` | Python 3.12, FastAPI, SQLAlchemy 2 async, Alembic, asyncpg | All clients               |
| **web** | `apps/web/` | TypeScript, Vite, React 19, TanStack Query, Radix Themes   | Browser users             |
| **mcp** | `apps/mcp/` | TypeScript, Model Context Protocol SDK, Express            | AI assistants (read-only) |

Plus one shared package today:

| Package       | Path                  | Purpose                                        |
| ------------- | --------------------- | ---------------------------------------------- |
| **api-types** | `packages/api-types/` | TypeScript types generated from `openapi.json` |

## How the apps stay in sync

The API's `openapi.json` is the single source of truth for the
contract. The web app and MCP server use the generated TypeScript
types, and CI fails any PR that lets the generated files drift from
the schema.

```mermaid
sequenceDiagram
    participant Dev as Developer
    participant API as apps/api
    participant Gen as scripts/gen_types.sh
    participant Web as packages/api-types
    participant CI as gen-types-check (CI)

    Dev->>API: edit router or schema
    Dev->>Gen: task gen:types
    Gen->>API: start uvicorn, GET /openapi.json
    Gen->>Web: openapi-typescript -> index.ts
    Dev->>Dev: commit generated files
    Dev->>CI: open PR
    CI->>Gen: re-run on CI
    CI->>CI: git diff --exit-code (fails on drift)
```

See [openapi-pipeline.md](openapi-pipeline.md) for the full pipeline,
how the generators read OpenAPI 3.1, and what to do when the CI drift
check fails.

## Request flow (public catalog read)

A typical read request from the web app:

```mermaid
sequenceDiagram
    participant U as User
    participant W as apps/web (React)
    participant Q as TanStack Query
    participant T as packages/api-types
    participant A as apps/api (FastAPI)
    participant D as PostgreSQL

    U->>W: navigate to /monsters
    W->>Q: useQuery({ key: ['monsters'] })
    Q->>A: GET /v1/monsters?page=1
    A->>D: SELECT ... ORDER BY ... LIMIT
    D-->>A: rows
    A-->>Q: { data: [...], links: {...}, meta: {...} }
    Q-->>W: typed via T (PaginatedResultset<MonsterSummary>)
    W-->>U: rendered list
```

Authenticated requests add two things to this path: the browser sends
an opaque, server-side session cookie, and it echoes a readable CSRF
cookie in a header on state-changing requests (double-submit CSRF).
Signed-in users can manage their account, curate catalog content into
books, and run or join campaigns that share those books. Per-user
homebrew authoring is still to come.

## Versioning and contracts

- The API mounts resource routers under `/v1/`. `/health` is
  intentionally unversioned because it is infrastructure, not a
  resource.
- The OpenAPI schema is served at `/openapi.json` as the OpenAPI 3.1
  document FastAPI builds
  ([ADR 0020](../decisions/0020-openapi-31-native.md)). See
  [openapi-pipeline.md](openapi-pipeline.md) for how the generators
  read it.
- Pagination follows the
  [White House API standards](https://github.com/WhiteHouse/api-standards):
  envelopes carry the records under `data`, and `metadata` with the
  `resultset` counters and `links`. Schemas live in
  `apps/api/app/schemas/pagination.py`. The
  [HTTP API conventions](../conventions/http-api.md) cover the rest of
  the contract's HTTP rules.

## Web architecture

The web app uses a
[bulletproof-react](https://github.com/alan2207/bulletproof-react)
features layout, with architectural boundaries enforced by ESLint via
`eslint-plugin-boundaries`. Cross-feature imports are blocked
outright.

See [web-features-layout.md](web-features-layout.md) for the layer
hierarchy, what is allowed where, and where to put new code that does
not fit a feature.

## Where to look next

- Want to add an endpoint? Read
  [recipes/adding-a-new-endpoint.md](../recipes/adding-a-new-endpoint.md).
- Want to run the system locally? Read
  [recipes/local-development.md](../recipes/local-development.md).
- Want to understand the codegen contract? Read
  [openapi-pipeline.md](openapi-pipeline.md).
- Looking for terminology? Read [../glossary.md](../glossary.md).
