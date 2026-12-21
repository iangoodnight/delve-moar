# delve-moar

[![CI (main)](https://github.com/iangoodnight/delve-moar/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/iangoodnight/delve-moar/actions/workflows/ci.yml)
[![CI (dev)](https://github.com/iangoodnight/delve-moar/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/iangoodnight/delve-moar/actions/workflows/ci.yml)
[![Deploy](https://github.com/iangoodnight/delve-moar/actions/workflows/deploy.yml/badge.svg)](https://github.com/iangoodnight/delve-moar/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A homebrew-first TTRPG utility suite for game masters: catalog,
encounter builder, and character tools, all self-hosted and
SRD-powered.

> **Status**: Phase 1b (accounts and content collections) in progress,
> v0.1.6. The SRD catalog in both the 2014 and 2024 editions, user
> accounts, books, campaigns with player invites and shared books, and
> a read-only MCP server are live; homebrew authoring is next. See the
> [roadmap](docs/roadmap.md).

## What this is

A monorepo with three apps that share an OpenAPI contract:

- a Python FastAPI backend
- a React web app
- a read-only MCP server for AI-assistant lookups

The contract is generated, not hand-written: the API's `openapi.json`
produces the web's TypeScript types, which the MCP server uses too.

## Quick start

> **Heads up:** `brew bundle` does not install Docker or Node. Install
> [Docker Desktop](https://www.docker.com/products/docker-desktop/)
> first (it is required for the local stack), and use a Node version
> manager (fnm or nvm) that honors `.nvmrc` for the pinned Node major.
> Everything else comes from `brew bundle`. Full list in
> [`CONTRIBUTING.md`](CONTRIBUTING.md#local-setup).

```sh
git clone git@github.com:iangoodnight/delve-moar.git
cd delve-moar
cp .env.example .env
brew bundle         # required tools (macOS); not Docker or Node, see above
task setup:dev      # git hooks, pnpm install, uv sync
task up             # docker compose, detached: postgres, api, web, mcp
task bootstrap      # first run: migrations + SRD, inside the api container
```

API at `http://localhost:8000`, web app at `http://localhost:5173`,
MCP server at `http://localhost:8080/mcp`. `task logs` follows the
logs, `task down` stops the stack (the database persists), and
`task dev` runs it in the foreground instead.

Self-hosting without contributing needs only Docker and
[Task](https://taskfile.dev): skip `brew bundle` and `task setup:dev`.
See
[Local development](docs/recipes/local-development.md#self-hosting-with-docker-only).

Full prerequisite list and tooling versions are in
[`CONTRIBUTING.md`](CONTRIBUTING.md#local-setup).

## Common tasks

Run from the repo root via `task <name>`:

| Task              | Description                            |
| ----------------- | -------------------------------------- |
| `task dev`        | Start the full stack in the foreground |
| `task up`         | Start the full stack in the background |
| `task down`       | Stop the full stack (keeps the data)   |
| `task logs`       | Follow the stack's logs                |
| `task bootstrap`  | Migrate and load the SRD, in Docker    |
| `task lint`       | Lint all services in parallel          |
| `task test`       | Run all tests in parallel              |
| `task build`      | Build all service artifacts            |
| `task gen:types`  | Regenerate OpenAPI types for web + MCP |
| `task db:migrate` | Apply pending Alembic migrations       |

A full list: `task --list`.

## Project structure

```
delve-moar/
├── .changeset/       # Changelog entries for the next release
├── apps/
│   ├── api/          # FastAPI (Python, uv)
│   ├── mcp/          # read-only MCP server (TypeScript)
│   └── web/          # React SPA (TypeScript, Vite)
├── packages/
│   ├── api-types/    # Generated OpenAPI TypeScript types (do not edit)
│   └── product/      # The product version, bumped by Changesets
├── infra/
│   └── docker-compose.yml
├── scripts/
│   └── gen_types.sh  # OpenAPI codegen pipeline
├── docs/             # Architecture, recipes, ADRs, roadmap, glossary
├── CHANGELOG.md      # Notable changes per release
├── VERSION           # Top-level monorepo version
└── Taskfile.yml      # Root task runner
```

## Documentation

- [Roadmap](docs/roadmap.md), what is shipping by phase
- [Architecture overview](docs/architecture/README.md), how the apps
  fit together
- [OpenAPI pipeline](docs/architecture/openapi-pipeline.md), the
  shared contract and codegen
- [Web features layout](docs/architecture/web-features-layout.md),
  bulletproof-react boundaries
- [Local development](docs/recipes/local-development.md), commands and
  gotchas
- [Adding a new endpoint](docs/recipes/adding-a-new-endpoint.md),
  end-to-end walkthrough
- [Architecture Decision Records](docs/decisions/README.md), why the
  project is shaped the way it is
- [Changelog](CHANGELOG.md), notable changes per release
- [Glossary](docs/glossary.md), D&D and project terms

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the full workflow:
branching, commits, PR conventions, and the OpenAPI source-of-truth
rule.

For security issues, see [`SECURITY.md`](SECURITY.md). Do not open a
public issue for security reports.

## License and attribution

Source code is licensed under the [MIT License](LICENSE). Game content
is drawn from the System Reference Documents 5.1 and 5.2 by Wizards of
the Coast LLC, used under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See
[NOTICE](NOTICE) for the full attribution.

DelveMoar is an independent, fan-made project and is not affiliated
with or endorsed by Wizards of the Coast. "Dungeons & Dragons" and
"D&D" are trademarks of Wizards of the Coast LLC. See
[`NOTICE`](NOTICE) for full attribution and trademark details.
