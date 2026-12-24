# Contributing to DelveMoar

Thanks for your interest. This document is the workflow guide. For
what the project is and how the apps fit together, see the
[README](README.md).

DelveMoar is a small project today, but the conventions here are
written as if many people might land in the repo. Following them keeps
the bar consistent.

Code style, naming, and structure conventions live in
[`docs/conventions/`](docs/conventions/README.md): a
[web style guide](docs/conventions/web-style-guide.md) (TypeScript,
React, CSS), a [Storybook guide](docs/conventions/storybook.md)
(stories and their tests), and a
[markdown style guide](docs/conventions/markdown-style-guide.md). Read
them before writing code; most rules are lint- or type-enforced, the
rest are review-enforced.

For other deeper material (architecture, recipes, glossary), see
[`docs/`](docs/README.md).

## Local setup

Install the required tools (macOS with Homebrew):

```bash
brew bundle          # installs the tools listed in Brewfile
```

`brew bundle` does **not** install Docker or Node; provision those two
separately:

- **Docker Desktop** is required for the local stack (`task dev`,
  `task up`, `task bootstrap`, and `task db:up` all run
  `docker compose`). Install
  [Docker Desktop](https://www.docker.com/products/docker-desktop/)
  and make sure it is running before any of them.
- **Node.js** is pinned to the major in [`.nvmrc`](.nvmrc) (currently
  26). Use a version manager that honors `.nvmrc`
  ([fnm](https://github.com/Schniz/fnm) or
  [nvm](https://github.com/nvm-sh/nvm)) and run `fnm use` / `nvm use`
  in the repo root. The Brewfile intentionally does not manage Node,
  so a Homebrew install cannot drift from the pinned major.

Or install everything manually: Node.js 26 (`.nvmrc`), pnpm 12+,
Python 3.12 + [uv](https://docs.astral.sh/uv/), Docker + Docker
Compose, [go-task](https://taskfile.dev),
[pre-commit](https://pre-commit.com), `shellcheck`, `shfmt`.

Then from the repo root:

```bash
task setup:dev   # git hooks, pnpm install, uv sync
cp .env.example .env
task up          # docker compose up, detached: postgres, api, web, mcp
task bootstrap   # first run: migrations + SRD, inside the api container
```

`task down` stops the stack and keeps the database; `task dev` runs it
in the foreground instead. More in
[Local development](docs/recipes/local-development.md).

Maintainers who work with the production infrastructure also need
`flyctl` and `terraform` (both in the Brewfile) and should run:

```bash
task setup:maintainer   # setup:dev + terraform init
```

Common workflows:

```bash
task lint        # all apps + shell scripts in parallel
task format      # auto-format all apps + shell scripts
task test        # all apps in parallel
task gen:types   # regenerate api-types from the live OpenAPI spec
task db:migrate  # apply pending Alembic migrations
```

A full task list: `task --list`.

## Testing

`task test` runs the suites in parallel: `task test:api`,
`task test:web`, `task test:mcp`, and `task test:shell` are the
individual tasks. The web app's stories run on their own, with
`task test:storybook`, because they need a browser.

### Shell scripts

`task test:shell` runs the
[bats](https://github.com/bats-core/bats-core) suite in
[`test/`](test/) against the helper scripts under `scripts/` (starting
with [`scripts/db_backup.sh`](scripts/db_backup.sh)). The tests are
hermetic — they stub `docker`, `fly`, and friends onto `PATH`, so they
need no running Postgres, Fly login, or network, and run anywhere
`bats-core` is installed (`brew bundle` provisions it). They run in CI
and on demand, but deliberately not in the git hooks, to keep the
commit loop fast.

### The API suite needs a running Postgres

Some API tests run against a real Postgres. Start the dev database —
the `postgres` service in
[`infra/docker-compose.yml`](infra/docker-compose.yml) — before
running the suite locally:

```bash
task db:up      # start only the postgres container
uv run pytest   # or `task test:api`, from apps/api
```

The test harness
([`apps/api/tests/conftest.py`](apps/api/tests/conftest.py)) derives a
dedicated `<db>_test` database from `DATABASE_URL` — for the default
`delve_moar`, that is `delve_moar_test` — creates the schema from the
model metadata, and isolates each test in a transaction that is rolled
back afterward (`join_transaction_mode="create_savepoint"`). It never
touches your dev database.

CI provisions this automatically: the API job in
[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs a
`postgres:17-alpine` service and sets `DATABASE_URL` on the pytest
step, so no extra setup is needed there.

Only the auth tests hit the database — the read-only SRD route tests
still use a mocked SQLAlchemy session and need no Postgres.

### The stories run in a browser

`task test:storybook` tests every Storybook story in headless
Chromium: it has to render, its play function to pass, and axe to find
no accessibility violation. The task downloads the browser when it is
missing. CI runs the same tests in its `Web — stories` job; the git
hooks do not. The [Storybook guide](docs/conventions/storybook.md)
covers how to write a story.

## Branch model

DelveMoar has one long-lived branch, `main`, which is also the repo
default. Every PR targets it. CI runs on every PR; merges happen once
review is approved and CI is green, always with a merge commit.

`main` holds unreleased work, and a merge into it deploys only
[staging](docs/runbooks/staging.md). Production runs the latest
release: a signed tag, `vX.Y.Z`, on a merge commit of `main` (see
[Cutting a release](#cutting-a-release-manual)). A fix that can't wait
for the rest of `main` ships from a `release/*` branch (see
[Shipping a hotfix](#shipping-a-hotfix)).

One ruleset covers `main` and the `release/*` branches, with no
bypass: changes arrive through PRs merged with a merge commit, every
commit is signed, every required check passes on a branch that is up
to date with its base, and every review thread is resolved.

The decision is recorded in
[ADR 0021](docs/decisions/0021-one-branch-signed-tags.md). Automating
the release steps is tracked in
[#102](https://github.com/iangoodnight/delvemoar/issues/102).

## Branching

Each piece of work starts as a GitHub issue. Branches are named:

```
<type>/<issue-number>-<short-slug>
```

Where `<type>` matches the conventional commit type (`feat`, `fix`,
`chore`, `docs`, `refactor`). Branch off `main`. Examples:

- `feat/46-monster-list-page`
- `fix/103-spell-search-pagination`
- `chore/71-codeowners-and-contributing`

One issue, one branch, one PR. Keep PRs small enough to review in a
sitting.

## Commits

Conventional Commits, enforced by commitlint as a `commit-msg` hook:

```
<type>(<scope>): <subject>

[optional body]

refs: #123
```

Common types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`,
`ci`, `build`.

Common scopes: `web`, `api`, `mcp`, `data`, `infra`, `repo`, `deps`.

The subject is imperative, lowercase, no trailing period. The body
explains **why** more than what.

End every commit with a `refs: #<issue>` trailer naming the issue the
work belongs to. It links the commit to its issue without closing it,
so each commit on a multi-commit branch still points back. Reserve the
closing keyword for the PR: put `Closes #<issue>` in the PR
description (not the commit body) so GitHub auto-closes the issue when
the PR merges into `main`. Commitlint enforces this with a
`references-empty` rule (Dependabot and release commits are exempt),
and `task setup:dev` sets a `.gitmessage` template so the trailer is
prefilled.

## Pull requests

1. Push your branch and open a PR against `main` (the default base).
2. The PR template fills in automatically. Walk every checkbox
   honestly.
3. CODEOWNERS auto-requests reviewers for the paths you touched.
4. CI runs lint, tests, and the type-generation diff check on every
   push.
5. Merge once checks are green and review is approved, with **Create a
   merge commit**, the only method the repository allows. Every commit
   on the branch lands on `main` as it is, so keep each one clean,
   with its `refs:` trailer.

The ruleset requires every commit to be signed and every required
check to pass on a branch that is up to date with `main`
([ADR 0021](docs/decisions/0021-one-branch-signed-tags.md)). Set up
[commit signing](https://docs.github.com/en/authentication/managing-commit-signature-verification/signing-commits)
before your first PR: an unsigned commit blocks the merge. If `main`
moves while your PR is open, bring the branch up to date (**Update
branch**, or merge `main` in locally) before merging.

If your PR changes the API:

- Run `task gen:types` and commit the regenerated files in the same
  PR.
- The `gen-types-check` CI job will fail otherwise.

If your PR changes the DB schema:

- Add the Alembic migration in the same PR.
- Mention any data backfill or downtime risk in the PR body.

## Reviewing a pull request

Reviewing is as much a part of the workflow as authoring. A reviewer
confirms the mechanics CI cannot fully judge, makes the calls tooling
does not catch, and guards what user data the change stores or
exposes. Approve and merge only when CI is green and the review is
satisfied.

### Mechanics to confirm

- **CI is green** on the latest push: lint, tests, and the
  `gen-types-check` type-generation diff job.
- **CODEOWNERS approval** is present for the paths the PR touches.
  Merge only once checks are green and the review is approved.
- **Conventional-commit title and clean commits.** The PR title is a
  conventional header, since it becomes the body of the merge commit.
  Every PR merges with a merge commit, so each commit on the branch
  lands as it is: fold fixups in before merging.
- **API changes:** `task gen:types` was run and the regenerated files
  in `packages/api-types/` are committed in the same PR, and the drift
  check passes.
- **Schema changes:** an Alembic migration is included, and any
  backfill or downtime risk is called out in the PR body.
- **Changelog:** a user-visible change has a changeset, and its
  entries read well to a user. CI checks only that a PR changing
  `apps/` has one, so check that an empty one is right.
- **Tests:** new or changed behavior is covered by tests.

### Judgement calls CI cannot catch

Some conventions are not (fully) machine-enforced. Check these by
hand, and link the relevant record when you flag one:

- **Code style and naming** beyond what the linters catch, per the
  [conventions](docs/conventions/README.md) and the web guide's
  review-enforced rules.
- **Web architectural boundaries** beyond what ESLint enforces, per
  [web features layout](docs/architecture/web-features-layout.md).
- **Coverage qualifying criteria** for pass-through wrappers, per
  [ADR 0008](docs/decisions/0008-frontend-coverage-policy.md).
- **Typography token ordering** caveats, per
  [ADR 0007](docs/decisions/0007-web-typography-system.md).
- **Access checks go through the policy module.** The book read and
  write rules (owner-or-public reads, owner-only writes) live in
  `apps/api/app/authz.py`, per
  [ADR 0011](docs/decisions/0011-campaign-model.md); endpoints call
  its helpers (`get_readable_book`, `get_writable_book`,
  `readable_books_predicate`) and never hand-roll owner or visibility
  checks inline.

### Privacy and data-exposure review

When a PR introduces or alters what user data is stored or exposed (a
new table or field on a user-facing entity, a new response schema, or
a new public projection), run a data-minimization and exposure pass
before approving:

- Is anything collected that the feature does not need?
- Is internal identity kept separate from public presentation?
- Is PII such as email kept out of public projections?
- Is there a deletion or retention consideration to record?

Raise anything that fails these checks on the PR.

## Changelog

DelveMoar keeps a single root [`CHANGELOG.md`](CHANGELOG.md) in the
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format. Pull
requests add their entries as changesets in
[`.changeset/`](.changeset/README.md), and each release gathers them
into its section. See
[ADR 0022](docs/decisions/0022-changesets-changelog.md) for the
reasoning.

### Per-PR

If your PR makes a user-visible change, add a changeset in the same
PR, with `pnpm changeset` or by hand. Its body holds the entries under
the appropriate headings (`Added`, `Changed`, `Deprecated`, `Removed`,
`Fixed`, `Security`), and its bump is `patch` unless the PR closes a
phase. [`.changeset/README.md`](.changeset/README.md) shows one.

Write entries in user-facing language, not as commit subjects.

- Good:
  `Added monster detail page with statblock and attribution footer.`
- Bad: `feat(web): add monster detail page`

When in doubt: would a non-contributor reading the release notes know
what changed? If yes, it deserves an entry.

A PR that changes `apps/` with nothing for users to notice (an
internal refactor, a test) adds an empty changeset instead, with
`pnpm changeset --empty`; CI fails without one. Tooling, CI, and
docs-only PRs can skip it. The PR template has a checkbox to confirm
either case.

### Cutting a release (manual)

When a phase milestone closes, or a change should ship, one
contributor cuts the release. It takes one PR, a signed tag, and a
GitHub Release. Publishing the GitHub Release deploys production.

1. **Open the release PR** from a branch named `chore/release-vX.Y.Z`:
   1. If the release closes a phase, add a changeset with a `minor`
      bump that says so
      ([ADR 0004](docs/decisions/0004-versioning-model.md)). Otherwise
      the changesets bump the patch version.
   2. Run `pnpm release:version`. It writes the
      `## [X.Y.Z] - YYYY-MM-DD` section of `CHANGELOG.md` from the
      changesets, copies the new version into [`VERSION`](VERSION),
      and deletes the changesets. If the release announces a
      deprecation whose `Link` header names the section's date, pass
      that date with `--date YYYY-MM-DD`.
   3. In [`SECURITY.md`](SECURITY.md), bump the supported-versions
      table so the new version is the latest supported and the prior
      release drops to unsupported.
   4. Commit all of it as `chore(release): vX.Y.Z`. The PR takes the
      same title, and the new `[X.Y.Z]` section as its body.
2. **Merge it, and check it on staging.** The merge deploys staging.
   When the **Deploy (staging)** workflow finishes, try the release at
   `https://staging.delvemoar.com`.
3. **Tag the PR's merge commit, signed, and check the tag:**

   ```bash
   git switch main && git pull
   sha=$(gh pr view <PR number> --json mergeCommit --jq .mergeCommit.oid)
   git tag -s vX.Y.Z -m "vX.Y.Z" "$sha"
   git push origin vX.Y.Z
   scripts/check_release_tag.sh vX.Y.Z "$sha"
   ```

   The Deploy workflow runs the same check, and a release that fails
   it doesn't deploy. Run it before publishing, while a bad tag can
   still be deleted (`git push --delete origin vX.Y.Z`, then
   `git tag -d vX.Y.Z`) and made again: a published release's tag is
   locked, and its version is never tagged again.

4. **If the release runs an Alembic migration, back up production
   first.** The deploy's release command runs `alembic upgrade head`
   before any machine is updated, so take a logical backup so a bad
   migration is recoverable:

   ```bash
   export PROD_DATABASE_URL=$(fly ssh console -a delvemoar-api -C 'printenv DATABASE_URL')
   task db:dump
   ```

   The dump holds every account's email address and password hash, so
   step 5 deletes it once the deploy is verified, and in any case
   within 7 days of the release
   ([data-retention.md](docs/data-retention.md#backups)). See the
   [Postgres backup and restore runbook](docs/runbooks/postgres-backup-restore.md).

5. **Publish a GitHub Release** for the tag, using the new `[X.Y.Z]`
   section as the body. The Deploy workflow then checks the tag,
   deploys the API to Fly.io, waits until it answers with this
   release, and deploys the web to Vercel. See
   [`docs/deploy.md`](docs/deploy.md) for the full deploy and rollback
   runbook.

   The deploy loads the vendored SRD snapshot right after migrations,
   so a release that changes the snapshot (`apps/api/data/srd/`) or
   the seed's content derivation (`scripts/seed_srd.py`) applies on
   its own; there is no manual reseed. The Deploy workflow's log only
   reports that the release command completed; read the expected
   inserted / updated counts in `fly logs -a delvemoar-api`, where the
   release machine's lines end with `release: done`.

   Confirm the swap with `curl https://api.delvemoar.com/health`:
   `version` should read `X.Y.Z` and `commit` the tagged SHA. If step
   4 took a dump, delete it now:

   ```bash
   rm backups/delvemoar-db-<timestamp>.dump
   ```

`pnpm release:version` writes the version and the changelog; opening
the release PR and tagging are still by hand, and automating them is
tracked in
[#102](https://github.com/iangoodnight/delvemoar/issues/102).

Per-app versions (`apps/api/pyproject.toml`, `apps/web/package.json`)
are not bumped by this ritual; they move with the app's own release
cadence. Today no app has a release cadence independent of the
monorepo, so per-app bumps are typically deferred.

### Shipping a hotfix

When production needs a fix and `main` holds work that can't ship yet,
release the fix from the last release's tag. These steps ship `v0.1.8`
as a fix to `v0.1.7`:

1. **Create the release branch** at the tag:

   ```bash
   git fetch origin --tags
   git push origin "v0.1.7^{commit}:refs/heads/release/v0.1.8"
   ```

2. **Merge the fix into it** through a PR, with its changeset, from a
   branch off `release/v0.1.8`. Merges into a release branch deploy
   nothing. To try the fix on staging, run the **Deploy (staging)**
   workflow on the release branch; the next merge into `main` puts
   staging back. If `main` has added a migration since the tag, that
   deploy stops, since staging's database is ahead of the branch:
   reverse the migration there first, as for an
   [API rollback](docs/deploy.md#api-rollback).
3. **Cut the release** [as above](#cutting-a-release-manual), with
   `release/v0.1.8` in place of `main`.
4. **Bring it back to `main`** through a PR, from a branch off `main`:

   ```bash
   git fetch origin
   git switch -c chore/merge-v0.1.8 origin/main
   git merge --no-ff origin/release/v0.1.8
   ```

   The merge brings `main` the fix, the changelog section, and the new
   version. The release branch can't be the PR's head itself: it is
   behind `main`, and its ruleset lets it change only through PRs.

## OpenAPI is the source of truth

The TypeScript types and Zod schemas in `packages/api-types/` are
generated from the API's `openapi.json`, not hand-written. If you find
yourself editing those files, regenerate them with `task gen:types`
instead.

### Endpoint docstrings render in Swagger

A FastAPI route handler's docstring becomes the endpoint _description_
in `openapi.json` and the Swagger UI, where it is the public API
documentation. Swagger collapses single line breaks, so the
Google-style `Args:`/`Returns:`/`Raises:` sections we use elsewhere
render as an unreadable run-on. Keep route-handler docstrings to a
short prose description (one line, or a summary plus a paragraph) and
put the detail into FastAPI's native, properly-rendered tools:
`summary=`, `Query(description=...)`, `Path(...)`, Pydantic
`Field(description=...)`, and the `responses=` map. Internal helper
functions (those not exposed as endpoints) keep full Google-style
docstrings. The docstring is still required (`ruff` pydocstyle), but a
one-line summary satisfies it.

## Web architectural boundaries

`apps/web` follows a
[bulletproof-react](https://github.com/alan2207/bulletproof-react)
features layout. Cross-feature imports are blocked by ESLint
(`apps/web/eslint.config.js`). If you are tempted to import from a
sibling feature, the right move is usually to lift shared logic into
`src/lib/` or `src/components/` rather than punching through the
boundary.

## Lint and formatting

ESLint and Prettier hold the conventions in
[`docs/conventions/`](docs/conventions/README.md). In `apps/web` and
`apps/mcp`, `pnpm lint` and `pnpm format:check` only report, while
`pnpm lint:fix` and `pnpm format` apply fixes; `task format:docs`
reflows the Markdown at 70 columns. The pre-commit hooks fix what they
can in the staged files, and CI fails on any error or warning left.

An ESLint rule may be broken at one site only (a line, a literal, a
function), never for a whole file or the repository, and the directive
gives the reason after `--`:

```ts
// eslint-disable-next-line @typescript-eslint/no-deprecated -- until #400
```

A reason too long for one line goes in a block comment, which may
wrap. A literal that spans lines takes a disable and enable pair
around it, each with its reason, because a fix would sort the lines
that a next-line directive leaves uncovered. A measured speed-up is a
reason too, and the directive then names the measurement. ESLint fails
on a directive without a reason and on one that no longer suppresses
anything.

Both apps run every rule of
[unicorn](https://github.com/sindresorhus/eslint-plugin-unicorn) that
their `eslint.config.js` does not turn off by name, and each rule it
turns off has its reason beside it. A rule that a unicorn update adds
is on from that update.

They also run every rule of
[eslint-plugin-regexp](https://github.com/ota-meshi/eslint-plugin-regexp),
and every pattern takes a flag: `v` in code that only Node runs (the
MCP server and the web app's config files), and `u` in code the
browser runs. The browsers we build for, Vite's default target, cannot
run `v` yet, so the web app's `tsconfig.app.json` stays at ES2023,
where TypeScript rejects it.

Three rules ask for judgment rather than a fix. A function takes ten
paths or fewer (`complexity`), so one that needs more splits into
parts. An `await` stays out of loops (`no-await-in-loop`): steps that
do not depend on each other run together with `Promise.all`, and steps
whose order matters go through `@goodnight-dev/async`. Every number
but `-1`, `0` and `1` has a name, tests included (`no-magic-numbers`):
a status code is an `HttpStatus` name from `@goodnight-dev/http`, and
the rest are `const`s.

A promise is awaited or handled, and a `void` no longer counts: each
app's `eslint.config.js` names the calls that are safe to leave, with
the reason. A function that returns a promise is `async` and returns
an awaited promise. A function takes three parameters at most, and one
that needs more takes an options object. Names follow one scheme
(`naming-convention`): camelCase, PascalCase for types and components,
UPPER_SNAKE_CASE for module constants, and the spelling of a name from
outside the code, such as an HTTP header, as it comes. A comment
spells a name as it is written (`URL`, `TypeScript`), with a name that
means code in backticks, and a TODO names its issue, as in
`TODO(#123)`.

The API runs every Ruff rule that its `pyproject.toml` does not turn
off by name, and each one it turns off, for the whole API or for
scripts, tests, or migrations, has its reason beside it. A rule that a
Ruff update adds is on from that update. A status code is a
`status.HTTP_*` name from FastAPI, tests included, and a test's other
values take a name or come from what the test set up, such as a
stubbed total or a fixture's own field. mypy runs in strict mode with
`warn_unreachable` and the optional error codes that strict leaves
off, which `pyproject.toml` lists: a method that overrides another
says `@override`, a `type: ignore` names its code, and an awaitable is
awaited.

In the API, a function takes five parameters at most, three of them
positionally (Ruff's `PLR0913` and `PLR0917`). A route's injected
dependencies come after a `*`, keyword-only, so only what a client
sends is positional, and a route that needs more than five groups them
in one dependency class: a list's paging, ordering, and search in a
`Listing`, its filters in a dataclass of their own, and an update's
preconditions, request, and response in a `ConditionalWrite`. A helper
with more takes keyword-only arguments or an object that bundles them,
as a book's content kinds do.

## Issues and labels

- New work: open an issue using one of the templates in
  `.github/ISSUE_TEMPLATE/`.
- Area labels: `area:web`, `area:api`, `area:data`, `area:infra`,
  `area:chore`, `area:docs`.
- Phase labels: `phase:1a`, `phase:1b`, `phase:backlog`.

## Reporting security issues

Please do not open a public issue for security vulnerabilities. See
[`SECURITY.md`](SECURITY.md) for the disclosure process.

## License

By contributing, you agree that your contributions will be licensed
under the [MIT License](LICENSE).
