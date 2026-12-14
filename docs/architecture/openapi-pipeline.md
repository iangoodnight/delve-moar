# OpenAPI pipeline

The API's `openapi.json` is the single source of truth for the contract between
the server and its clients. The TypeScript types and Zod schemas in
`packages/api-types` are generated from it. CI fails any PR that lets the
generated files drift.

This document explains how the pipeline works, when to run it, and what to do
when it breaks.

## Why a generated client

The shape of every request and response is defined once, in the API's Pydantic
schemas. The clients then receive that shape automatically:

- The web app gets compile-time type safety for every endpoint without
  hand-writing TypeScript that mirrors the Python.
- Drift between client and server is impossible to commit, because CI re-runs
  the generator and diffs the output.

The cost is that these files in the tree are generated, never hand-edited:

- `packages/api-types/src/index.ts` (TypeScript types)
- `packages/api-types/src/zod/` (Zod schemas)

If you find yourself wanting to edit either, regenerate them instead.

## The pipeline, step by step

`scripts/gen_types.sh` does four things in sequence:

```mermaid
flowchart LR
    A[Start uvicorn<br/>in apps/api] --> B[Wait for /health<br/>to respond]
    B --> C[openapi-typescript<br/>-> packages/api-types]
    C --> D[Kubb<br/>-> packages/api-types/src/zod]
    D --> E[Stop uvicorn<br/>via trap on EXIT]
```

1. **Start the API in the background.** `uv run uvicorn app.main:app` on port
   8000, log level `warning`. The script captures the PID and sets a `trap` so
   the server is killed on exit, even if a later step fails.
2. **Wait for `/health` to respond.** Up to 30 seconds. If the API never becomes
   healthy, the script bails with a pointer to check `apps/api` for errors.
3. **Generate TypeScript types.** `pnpm dlx openapi-typescript` reads
   `http://localhost:8000/openapi.json` and writes
   `packages/api-types/src/index.ts`. The web app imports from
   `@delve-moar/api-types`, which is a workspace package.
4. **Generate the Zod schemas.** Kubb (configured in
   `packages/api-types/kubb.config.ts`) reads the same URL and writes the
   schemas under `packages/api-types/src/zod/`. The script then trims trailing
   whitespace and adds the final newline, as the pre-commit hooks would, so the
   CI drift check sees the same output.

When you regenerate, commit anything that diffs in:

```
packages/api-types/src/index.ts
packages/api-types/src/zod/
```

## Running it

From the repo root:

```sh
task gen:types
```

That is just an alias for `bash scripts/gen_types.sh`. Both work.

You should run it any time you change:

- A Pydantic schema in `apps/api/app/schemas/`
- A SQLAlchemy model that is exposed in a response
- A FastAPI router signature, response model, query params, or status codes
- The OpenAPI metadata (title, version, tags, descriptions) in
  `apps/api/app/main.py`
- Anything that changes how the schema is serialized (e.g. the OpenAPI 3.0
  downgrade in `apps/api/app/openapi.py`)

Forgetting is harmless locally, because CI catches it.

## The OpenAPI 3.1 to 3.0.3 downgrade

FastAPI plus Pydantic v2 emits OpenAPI 3.1 by default. The API downgrades the
schema to 3.0.3 at serve time, as
[ADR 0005](../decisions/0005-openapi-30-downgrade.md) decided, because the Go
CLI's generator, `oapi-codegen`, could not read 3.1. The CLI left the repository
in [#621](https://github.com/iangoodnight/delve-moar/issues/621), so nothing
needs 3.0 any more.

The implementation lives in `apps/api/app/openapi.py` and is wired up at the
bottom of `apps/api/app/main.py`:

```python
_base_openapi = app.openapi

def _openapi_30() -> dict[str, Any]:
    return downgrade_to_openapi_30(_base_openapi())

app.openapi = _openapi_30  # type: ignore[method-assign]
```

This is a temporary workaround.
[#585](https://github.com/iangoodnight/delve-moar/issues/585) will serve 3.1
natively and remove the override, the helper, and this note.

If you see codegen fail with a parser error on your local machine but the same
schema works in the browser at `/docs`, the most likely cause is that the
downgrade helper is mishandling something new in your schema. Open an issue and
tag it `area:api`.

## CI drift check

The `gen-types-check` job in `.github/workflows/ci.yml` runs the same script on
every PR, then:

```sh
git diff --exit-code \
  packages/api-types/src/index.ts \
  packages/api-types/src/zod
```

If anything diffs, the job fails with:

```
Generated types are out of date.
Run 'task gen:types' locally and commit the updated files.
```

Fix is mechanical: run `task gen:types` locally, commit the diff, push.

The job depends on `lint-and-test-api` (so a broken API does not also flood the
queue with confusing drift failures).

## Common failure modes

### `task gen:types` hangs forever

The API is not becoming healthy. Check the script output for the API's own log
messages, or run the API directly:

```sh
cd apps/api && uv run uvicorn app.main:app --port 8000
```

Most likely: a Python import error, a config validation error, or postgres not
reachable. The script does not need a database connection itself, but `app.main`
calls `init_db` at startup.

### `pnpm dlx openapi-typescript` fails with a network error

`pnpm dlx` resolves the package on first run. Behind a corporate proxy or with a
stale registry mirror, it will fail. Try:

```sh
pnpm dlx openapi-typescript@latest --version
```

to force a re-resolve.

### CI drift check passes locally but fails on CI

Usually whitespace or line endings. The repo enforces LF via `.gitattributes`.
Re-run `task gen:types`, check `git status`, and confirm nothing else
(autoformatters, IDE plugins) is modifying the generated files on save.

### You hand-edited a generated file by accident

Re-run `task gen:types` to overwrite. The generated files have a "do not edit"
comment at the top for this reason.

## Where to look next

- [Architecture overview](README.md), the wider context for the pipeline
- [Adding a new endpoint](../recipes/adding-a-new-endpoint.md), where this
  pipeline is exercised end-to-end
- `scripts/gen_types.sh`, the script itself
- `packages/api-types/kubb.config.ts`, the Zod generator config
- `apps/api/app/openapi.py`, the 3.1 to 3.0.3 downgrade helper
- `.github/workflows/ci.yml`, the `gen-types-check` job
