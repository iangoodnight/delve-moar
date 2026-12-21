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

DelveMoar uses two long-lived branches:

- **`dev`** is the integration branch and the repo default. All PRs
  target `dev`. CI runs on every PR; merges happen once review is
  approved and CI is green, always with a merge commit.
- **`main`** is the release branch. It receives merges from `dev` only
  at release moments, via a `dev` → `main` Release PR. Tags (`v0.1.0`,
  etc.) live on `main`, and the production CD workflow watches for
  those tags (see [Cutting a release](#cutting-a-release-manual)).

A ruleset on each branch enforces the model, with no bypass: changes
arrive through PRs merged with a merge commit, every commit is signed,
every required check passes on a branch that is up to date with its
base, and every review thread is resolved.

This split keeps `main` deployable at every commit while `dev` carries
day-to-day integration. The decision is recorded in
[ADR 0018](docs/decisions/0018-merge-commits-and-rulesets.md), which
carries forward the model from
[ADR 0009](docs/decisions/0009-branch-model.md). Future automation of
the release ritual is tracked in
[#102](https://github.com/iangoodnight/delve-moar/issues/102).

## Branching

Each piece of work starts as a GitHub issue. Branches are named:

```
<type>/<issue-number>-<short-slug>
```

Where `<type>` matches the conventional commit type (`feat`, `fix`,
`chore`, `docs`, `refactor`). Branch off `dev` (the default branch).
Examples:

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
the PR merges to `dev` (the default branch). Commitlint enforces this
with a `references-empty` rule (Dependabot and release commits are
exempt), and `task setup:dev` sets a `.gitmessage` template so the
trailer is prefilled.

## Pull requests

1. Push your branch and open a PR against `dev` (the default base).
2. The PR template fills in automatically. Walk every checkbox
   honestly.
3. CODEOWNERS auto-requests reviewers for the paths you touched.
4. CI runs lint, tests, and the type-generation diff check on every
   push.
5. Merge once checks are green and review is approved, with **Create a
   merge commit**, the only method the repository allows. Every commit
   on the branch lands on `dev` as it is, so keep each one clean, with
   its `refs:` trailer.

The `dev` ruleset requires every commit to be signed and every check
it lists to pass on a branch that is up to date with `dev`
([ADR 0018](docs/decisions/0018-merge-commits-and-rulesets.md)). Set
up
[commit signing](https://docs.github.com/en/authentication/managing-commit-signature-verification/signing-commits)
before your first PR: an unsigned commit blocks the merge. If `dev`
moves while your PR is open, bring the branch up to date (**Update
branch**, or merge `dev` in locally) before merging.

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
  Every PR, a Release PR included, merges with a merge commit, so each
  commit on the branch lands as it is: fold fixups in before merging.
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

When a phase milestone closes, one contributor cuts the release. The
release lives at the `dev` → `main` boundary: `main` is the deployable
branch, so the version-bump + changelog dating happens on `dev`, and
the tag goes on `main` after the release PR merges.

1. **On `dev`, in a single PR:**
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
   4. Commit all of it as `chore(release): vX.Y.Z`, and merge the PR
      into `dev`.
2. **Open a `dev` → `main` Release PR** titled
   `chore(release): vX.Y.Z`. The body is the new `[X.Y.Z]` section of
   the changelog. Use the conventional-commit form (not a bare
   `Release vX.Y.Z`): if the merge ever adopts the PR title as its
   subject, or the commitlint back-merge guard is later removed, a
   conventional title still passes when the release commit is
   re-linted during a back-merge.
3. **Merge the Release PR with "Create a merge commit"**, the only
   method the `main` ruleset allows. A merge commit matters here for
   two reasons:
   - **Ancestry.** A squash would collapse every commit on `dev` into
     a single new commit on `main` with no shared ancestry, so the
     next release would see every touched file as a conflict against
     the squashed history. A real merge keeps `main`'s lineage (and
     keeps `main` an ancestor of `dev`, per the back-merge in step 7).
   - **Commitlint.** A merge commit's `Merge ...` subject is ignored
     by commitlint, but a squash produces a normal subject that gets
     re-linted when `main` is later back-merged into `dev`. The v0.1.0
     / v0.1.2 `Release vX.Y.Z` squashes are exactly the commits that
     broke that check.

   The `main` ruleset also requires the Release PR to be up to date
   with `main`, so the previous release's back-merge (step 7) must be
   in `dev` first. Do not use **Update branch** on a Release PR: it
   would push a merge commit straight to `dev`, which the `dev`
   ruleset lets change only through PRs.

   If `dev` and `main` ever diverge again, as the squashed v0.1.0 and
   v0.1.2 releases left them (you will see conflicts on `VERSION`,
   `CHANGELOG.md`, etc.), branch from `main` to `release/vX.Y.Z`,
   merge `dev` into it (resolving conflicts in `dev`'s favor), and
   open the Release PR from that branch instead. The
   `Main branch guard` workflow accepts `dev` or `release/*` heads.

4. **Tag the merge commit on `main`:**
   ```bash
   git checkout main && git pull
   git tag vX.Y.Z && git push origin vX.Y.Z
   ```
5. **If the release runs an Alembic migration, back up production
   first.** The deploy's release command runs `alembic upgrade head`
   before any machine is updated, so take a logical backup so a bad
   migration is recoverable:
   ```bash
   export PROD_DATABASE_URL=$(fly ssh console -a delvemoar-api -C 'printenv DATABASE_URL')
   task db:dump
   ```
   The dump holds every account's email address and password hash, so
   step 6 deletes it once the deploy is verified, and in any case
   within 7 days of the release
   ([data-retention.md](docs/data-retention.md#backups)). See the
   [Postgres backup and restore runbook](docs/runbooks/postgres-backup-restore.md).
6. **Create a GitHub Release** pointing at the tag, using the new
   `[X.Y.Z]` section as the body. The production CD workflow fires on
   the tag and deploys the API to Fly.io; Vercel deploys the web
   automatically on the `main` push. See
   [`docs/deploy.md`](docs/deploy.md) for the full deploy and rollback
   runbook.

   The deploy loads the vendored SRD snapshot right after migrations,
   so a release that changes the snapshot (`apps/api/data/srd/`) or
   the seed's content derivation (`scripts/seed_srd.py`) applies on
   its own; there is no manual reseed. The CD log's `Deploy to Fly.io`
   step only reports that the release command completed; read the
   expected inserted / updated counts in `fly logs -a delvemoar-api`,
   where the release machine's lines end with `release: done`.

   Confirm the swap with `curl https://api.delvemoar.com/health`:
   `version` should read `X.Y.Z` and `commit` the tagged SHA. If step
   5 took a dump, delete it now:

   ```bash
   rm backups/delvemoar-db-<timestamp>.dump
   ```

7. **Back-merge `main` into `dev`.** Once the deploy is verified
   healthy, merge `main` back into `dev` so `main` stays an ancestor
   of `dev` and the next release is a plain `dev` → `main` PR with no
   conflicts (retiring the `release/*` workaround in step 3). Cut a
   dedicated throwaway branch from `main` for the PR head; **never
   open the back-merge PR with `main` itself as the head branch.**
   ```bash
   git checkout main && git pull
   git checkout -b chore/backmerge-vX.Y.Z
   git push -u origin chore/backmerge-vX.Y.Z
   gh pr create --base dev --head chore/backmerge-vX.Y.Z \
     --title "chore: back-merge vX.Y.Z into dev"
   ```
   Merge it with a **merge commit** (the only method, and the right
   one for the reasons in step 3). The PR goes through the `dev`
   ruleset like any other: every required check, on a branch that is
   up to date with `dev`. If `dev` moved after the release, use
   **Update branch** on the back-merge PR first; the update lands on
   the throwaway branch, not on `dev`. The dedicated branch avoids two
   hazards:
   - **`main` deletion.** The repo's "automatically delete head
     branches" setting deletes the PR head on merge. With `main` as
     the head it deletes `main` (it did during v0.1.3; `main` had to
     be restored by hand). The throwaway branch is what gets deleted
     instead. `main`'s ruleset also refuses deletion, as a backstop.
   - **Commitlint.** The dedicated-branch back-merge is not covered by
     the `head == main` skip in
     [`commitlint.yml`](.github/workflows/commitlint.yml), but it
     stays green anyway: after the first reconciliation `main` and
     `dev` share history, so the only new first-parent commit is the
     release merge (a `Merge ...` subject commitlint ignores).

`pnpm release:version` writes the version and the changelog; opening
the release PR and tagging are still by hand, and automating them is
tracked in
[#102](https://github.com/iangoodnight/delve-moar/issues/102).

Per-app versions (`apps/api/pyproject.toml`, `apps/web/package.json`)
are not bumped by this ritual; they move with the app's own release
cadence. Today no app has a release cadence independent of the
monorepo, so per-app bumps are typically deferred.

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
