# Local development

Reference card for day-to-day work in DelveMoar. For first-time setup, see the
[Quick start](../../README.md#quick-start) in the root README.

## One-time setup

After cloning, in order:

```sh
cp .env.example .env       # defaults work for local Docker dev
task setup                 # git hooks, codegen tools, and all app deps
```

`task setup` installs the pre-commit hooks at three stages (`pre-commit`,
`commit-msg`, and `pre-push`), the oapi-codegen tool, and the JavaScript, Python
(uv), and Go dependencies. The hooks run automatically on the corresponding git
operations; see [hooks](#hooks) below.

Then bring the stack up and load the database once:

```sh
task up          # postgres, api, web, and mcp, in the background
task bootstrap   # apply migrations and load the SRD, inside the api container
```

`task bootstrap` runs in Docker, so it needs no local Python or uv. It is safe
to re-run, and is worth re-running after pulling new migrations or SRD content.

### Self-hosting with Docker only

To run the stack without contributing, you need only Docker and
[Task](https://taskfile.dev); skip `task setup`:

```sh
cp .env.example .env
task up
task bootstrap
```

`task down` stops it again, and keeps the database for next time.

## Day to day

| To...                                      | Run                                                                                             |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Start everything (postgres, api, web, mcp) | `task dev` (foreground) or `task up` (background)                                               |
| Stop everything (keeps the database)       | `task down`                                                                                     |
| Follow logs                                | `task logs`, or `task logs -- api mcp` for some services                                        |
| Migrate and load the SRD in Docker         | `task bootstrap`                                                                                |
| Start only postgres + api                  | `task dev:api`                                                                                  |
| Run the MCP server on the host             | `task dev:mcp` (against a running `task dev:api`)                                               |
| Start only postgres                        | `task db:up`                                                                                    |
| Stop only postgres                         | `task db:down`                                                                                  |
| Lint everything                            | `task lint`                                                                                     |
| Lint one app                               | `task lint:api`, `task lint:web`, `task lint:mcp`, `task lint:cli`, `task lint:shell`           |
| Format everything                          | `task format`                                                                                   |
| Format one app                             | `task format:api`, `task format:web`, `task format:mcp`, `task format:cli`, `task format:shell` |
| Test everything                            | `task test`                                                                                     |
| Test one suite                             | `task test:api`, `task test:web`, `task test:mcp`, `task test:cli`, `task test:shell`           |
| Build everything                           | `task build`                                                                                    |
| Regenerate OpenAPI types                   | `task gen:types`                                                                                |
| Apply pending DB migrations                | `task db:migrate` (host, uv) or `task bootstrap` (Docker)                                       |
| Roll back the last migration               | `task db:rollback`                                                                              |
| Create a new DB migration                  | `task db:revision -- "..."`                                                                     |

Full list: `task --list`.

## Service URLs (when `task dev` or `task up` is running)

| Service        | URL                                |
| -------------- | ---------------------------------- |
| API            | http://localhost:8000              |
| Swagger UI     | http://localhost:8000/docs         |
| ReDoc          | http://localhost:8000/redoc        |
| OpenAPI JSON   | http://localhost:8000/openapi.json |
| Web app (Vite) | http://localhost:5173              |
| MCP endpoint   | http://localhost:8080/mcp          |
| MCP health     | http://localhost:8080/health       |
| Postgres       | localhost:5432 (per `.env`)        |

The ports come from `API_PORT`, `WEB_PORT`, `MCP_PORT`, and `POSTGRES_PORT` in
`.env`.

## Hooks

`task setup` installs three hook stages via
[pre-commit](https://pre-commit.com/):

| Stage        | What runs                                                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pre-commit` | trailing whitespace, end-of-file fixer, check yaml/json/toml, no large files, shellcheck, shfmt, ruff (check + format), golangci-lint (cli), eslint (web), prettier (web) |
| `commit-msg` | commitlint (Conventional Commits)                                                                                                                                         |
| `pre-push`   | pytest (api), vitest (web), go test (cli)                                                                                                                                 |
| skip a hook  | `git commit --no-verify` for `pre-commit`/`commit-msg` (please don't); for `pre-push`, `git push --no-verify`                                                             |

Skipping hooks is a code smell. The hooks exist because CI runs the same checks;
skipping locally just delays the failure.

## Database

The local database is a Docker container managed by Docker Compose. State lives
in a named volume and survives container restarts.

### Reset the database

To wipe and reseed from scratch:

```sh
task down -- --volumes   # stop the stack and delete the database volume
task up
task bootstrap
```

The `init.sql` in `infra/postgres/` runs once when the volume is first created;
it sets up extensions like `uuid-ossp` and `pgcrypto`.

### Connect with psql

```sh
docker exec -it $(docker ps -qf "name=postgres") \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
```

(Variables come from your `.env`.)

### Seeding SRD data

```sh
task seed:srd               # everything
task seed:srd:monsters      # just monsters
task seed:srd:spells        # just spells
task seed:srd:items         # equipment + magic items
```

These run on the host with uv; `task bootstrap` runs the full seed inside the
api container instead. Source: the vendored snapshot under `apps/api/data/srd/`,
so seeding works offline. Both editions load: the 2014 rules (SRD 5.1) and the
2024 rules (SRD 5.2); the API serves 2014 unless a request passes
`edition=2024`. Idempotent: re-running leaves unchanged records alone.
Maintainers refresh the snapshot from [dnd5eapi.co](https://www.dnd5eapi.co)
with `task srd:refresh` (see
[deploy.md](../deploy.md#refreshing-the-srd-snapshot)).

## MCP server

The `mcp` compose service runs the [MCP server](../../apps/mcp/README.md)'s
Streamable HTTP transport against the compose `api` service, so its tools return
your local data. In dev it mounts `apps/mcp/src`, recompiles with `tsc --watch`,
and restarts on change, the same way the api and web services reload.

To work on the MCP server outside Docker, run `task dev:api` in one terminal and
`task dev:mcp` in another. `task dev:mcp` runs the same watch loop on the host
(it needs `task setup` for the Node dependencies) and points it at
`http://localhost:$API_PORT`. Stop the full stack first, since both serve on
`MCP_PORT`.

Check that it is up and lists its tools:

```sh
curl localhost:8080/health
curl -s localhost:8080/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## OpenAPI types

When you change a router or schema, regenerate the client code:

```sh
task gen:types
```

Commit any diff in:

- `packages/api-types/src/index.ts` (TypeScript)
- `apps/cli/internal/apiclient/client.gen.go` (Go)
- `apps/cli/go.mod`, `apps/cli/go.sum` (only if Go deps changed)

CI will fail your PR if the generated files drift. See
[architecture/openapi-pipeline.md](../architecture/openapi-pipeline.md) for the
full pipeline and the OpenAPI 3.0 downgrade quirk.

## Migrations

Alembic lives in `apps/api/alembic/`. Common commands:

```sh
# Create a new migration from autogenerate (after editing models)
task db:revision -- "add conditions table"

# Apply all pending migrations
task db:migrate

# Roll back the most recent migration
task db:rollback

# See current revision
cd apps/api && uv run alembic current

# See history
cd apps/api && uv run alembic history
```

Always inspect autogenerated migrations before committing them. Alembic catches
schema diffs but does not always reach the right SQL.

## Common gotchas

### "Port 8000 / 5173 / 8080 / 5432 is already in use"

Another stack (or a stray uvicorn / vite / node / postgres) is already running.
`task down` stops a stack started from this checkout. To run a second one
alongside it (for example from a git worktree), give that checkout's `.env` its
own `COMPOSE_PROJECT_NAME` and ports (`API_PORT`, `WEB_PORT`, `MCP_PORT`,
`POSTGRES_PORT`), so the two stacks do not share containers, volumes, or ports.

### "Container exits immediately on `task dev`"

Most often, a missing `.env`. Run `cp .env.example .env` once.

### Pre-commit installed but not running

Run `task setup` again (it is idempotent). If hooks still do not run, check
`.git/hooks/pre-commit` exists and is executable.

### `pnpm install` is slow or fails

This repo uses pnpm workspaces. Install from the repo root, not from inside an
app:

```sh
# in repo root
pnpm install
```

Inside `apps/web`, `pnpm install` will work but is slower because pnpm walks up
to the workspace root anyway.

### Web tests cannot find a generated type

You changed the API but did not regenerate. Run `task gen:types`. If you have
not started the API since the change, `gen:types` will start it for you in the
background.

### Pytest passes locally but fails on CI

Two common causes: a test relies on local DB state (CI does not have seeded
data; tests that need data should use fixtures), or a test relies on local
environment variables not in `.env.example`.

### "Architectural boundary" ESLint error in the web app

You imported across features, or from a layer that is not allowed to import from
the source layer. See
[architecture/web-features-layout.md](../architecture/web-features-layout.md)
for what is allowed.

## Where to look next

- [Architecture overview](../architecture/README.md)
- [Adding a new endpoint](adding-a-new-endpoint.md), an end-to-end tutorial
- [Glossary](../glossary.md)
- `Taskfile.yml`, every task defined
- `infra/docker-compose.yml`, the dev environment
