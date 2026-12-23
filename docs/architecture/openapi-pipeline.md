# OpenAPI pipeline

The API's `openapi.json` is the single source of truth for the
contract between the server and its clients. The TypeScript types and
Zod schemas in `packages/api-types` are generated from it. CI fails
any PR that lets the generated files drift.

This document explains how the pipeline works, when to run it, and
what to do when it breaks.

## Why a generated client

The shape of every request and response is defined once, in the API's
Pydantic schemas. The clients then receive that shape automatically:

- The web app gets compile-time type safety for every endpoint without
  hand-writing TypeScript that mirrors the Python.
- Drift between client and server is impossible to commit, because CI
  re-runs the generator and diffs the output.

The cost is that these files in the tree are generated, never
hand-edited:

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

1. **Start the API in the background.** `uv run uvicorn app.main:app`
   on `127.0.0.1`, on a free port the operating system picks, log
   level `warning`. Not port 8000: the Docker stack's API publishes
   it, and a server from another checkout (the main one, seen from a
   git worktree) would answer the health check and hand over its own
   document. The script captures the PID and sets a `trap` so the
   server is killed on exit, even if a later step fails.
2. **Wait for `/health` to respond.** Up to 30 seconds. If the server
   exits first, or never becomes healthy, the script stops with an
   error.
3. **Generate TypeScript types.** `pnpm dlx openapi-typescript` reads
   the server's `/openapi.json` and writes
   `packages/api-types/src/index.ts`. The web app imports from
   `@delvemoar/api-types`, which is a workspace package. `--immutable`
   makes every property and array `readonly`, so the apps read a body
   and copy it, never change it in place.
4. **Generate the Zod schemas.** Kubb (configured in
   `packages/api-types/kubb.config.ts`) reads the same document, from
   the URL the script passes in `OPENAPI_URL`, and writes the schemas
   under `packages/api-types/src/zod/`. The script then trims trailing
   whitespace and adds the final newline, as the pre-commit hooks
   would, so the CI drift check sees the same output.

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
- A FastAPI router signature, response model, query params, or status
  codes
- The OpenAPI metadata (title, version, tags, descriptions) in
  `apps/api/app/main.py`
- What the API adds to the document in `apps/api/app/openapi.py`

Forgetting is harmless locally, because CI catches it.

## Using the Zod schemas

The schemas import `zod`, which `@delvemoar/api-types` declares as a
peer dependency: an app that imports `@delvemoar/api-types/zod` lists
`zod` 4 in its own dependencies, as the web app and the MCP server do.

The generated files import each other with `.ts` extensions, which
Node needs to run them as source. The web app's TypeScript config
allows them (`allowImportingTsExtensions`), and the MCP server's
rewrites them (`rewriteRelativeImportExtensions`), so its `nodenext`
build accepts them.

Coercion is off: a number field accepts a number, never the string
`"5"`, in request bodies and query parameters alike. Kubb's `coercion`
option applies to every schema at once, so code that validates query
parameters read from a URL converts them first.

## OpenAPI 3.1

FastAPI builds an OpenAPI 3.1 document from the routes and the
Pydantic schemas, and the API serves it as built
([ADR 0020](../decisions/0020-openapi-31-native.md)). The additions
are documentation the routes and FastAPI leave out:
`apps/api/app/openapi.py` adds the `WWW-Authenticate` challenge to
every documented 401, and `additionalProperties` to a validation
error's `ctx`. FastAPI describes `ctx` as a bare object, which the
generators read as an empty one, though Pydantic fills it with the
failed rule's values. Both are wired up at the bottom of
`apps/api/app/main.py`:

```python
_base_openapi = app.openapi

def _openapi() -> dict[str, Any]:
    return document_validation_context(document_401_challenge(_base_openapi()))

app.openapi = _openapi  # type: ignore[method-assign]
```

Until [#585](https://github.com/iangoodnight/delvemoar/issues/585),
the API converted the document to 3.0.3 for the Go CLI's generator
([ADR 0005](../decisions/0005-openapi-30-downgrade.md), superseded by
0020).

### Nullable fields

A field that can be `null` (`T | None` in a Pydantic schema) is an
`anyOf` with `{"type": "null"}` in the document, around a type or a
reference. Both generators keep the `null`:

- openapi-typescript types the field `T | null`, so `tsc` makes
  callers handle it. A book's `owner`, for example, is
  `Author | null`, and it is `null` on a system book.
- Kubb writes a `z.union` of the type and `z.null()`, with
  `.optional()` when the field may be left out, and keeps limits such
  as `.max(2000)` inside the union.

### Adding or upgrading a generator

Every generator in the pipeline reads OpenAPI 3.1. Before adding one,
or taking a new major of one, generate from the current document and
read the diff. Kubb 4 read 3.1 but kept only the first rule of each
union branch, so the limits on nullable fields would have dropped out
of the Zod schemas with no error.

If a generator fails on the document, or drops something from it,
while `/docs` shows it correctly, check that generator's 3.1 support
first. If the document itself is wrong, open an issue and tag it
`area:api`.

## CI drift check

The `gen-types-check` job in `.github/workflows/ci.yml` runs the same
script on every PR, then:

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

Fix is mechanical: run `task gen:types` locally, commit the diff,
push.

The job depends on `lint-and-test-api` (so a broken API does not also
flood the queue with confusing drift failures).

## Common failure modes

### `task gen:types` stops before generating anything

"The API server exited before it answered" means the API failed to
start; its errors are in the output just above. "API did not start
after 30s" means it never answered `/health`. Either way, run the API
directly to see why (on a port the Docker stack leaves free):

```sh
cd apps/api && uv run uvicorn app.main:app --port 8001
```

Most likely: a Python import error, a config validation error, or
postgres not reachable. The script does not need a database connection
itself, but `app.main` calls `init_db` at startup.

### `pnpm dlx openapi-typescript` fails with a network error

`pnpm dlx` resolves the package on first run. Behind a corporate proxy
or with a stale registry mirror, it will fail. Try:

```sh
pnpm dlx openapi-typescript@latest --version
```

to force a re-resolve.

### CI drift check passes locally but fails on CI

Usually whitespace or line endings. The repo enforces LF via
`.gitattributes`. Re-run `task gen:types`, check `git status`, and
confirm nothing else (autoformatters, IDE plugins) is modifying the
generated files on save.

### You hand-edited a generated file by accident

Re-run `task gen:types` to overwrite. The generated files have a "do
not edit" comment at the top for this reason.

## Where to look next

- [Architecture overview](README.md), the wider context for the
  pipeline
- [Adding a new endpoint](../recipes/adding-a-new-endpoint.md), where
  this pipeline is exercised end-to-end
- `scripts/gen_types.sh`, the script itself
- `packages/api-types/kubb.config.ts`, the Zod generator config
- `apps/api/app/openapi.py`, what the API adds to FastAPI's document
- [ADR 0020](../decisions/0020-openapi-31-native.md), why the document
  is served as FastAPI builds it
- `.github/workflows/ci.yml`, the `gen-types-check` job
