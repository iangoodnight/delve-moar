# 0022. Changelog convention: a changeset per pull request, Keep a Changelog sections at release

- Status: accepted
- Date: 2026-12-19

## Context

ADR [0006](0006-changelog-convention.md) keeps one root `CHANGELOG.md`
in the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
format. Each PR adds its entries under `[Unreleased]`, a checkbox in
the PR template stands in for a check, and a release renames
`[Unreleased]` to the dated version by hand. The product version lives
in the root `VERSION` file (ADR [0004](0004-versioning-model.md)),
which the API's image reads for `/health`.

The shared `[Unreleased]` list is where PRs collide. The v0.1.5 cut
had to fold two `### Deprecated` headings that parallel merges left
behind, and v0.1.6's entries were placed to dodge each other. ADR 0006
named changelog fragments as the way out once the conflicts became
real. Dating the section and bumping `VERSION` are hand steps in every
release, and the checkbox is the only reminder to write an entry.

The changelog is also part of the API's contract. A response that uses
a deprecated behavior carries a `Link` to the release section that
announced the deprecation, in `CHANGELOG.md` on `main`
(`apps/api/app/deprecations.py`). The anchor `#015---2026-12-01` comes
from the heading `## [0.1.5] - 2026-12-01`, so the heading form and
the six sections (Added, Changed, Deprecated, Removed, Fixed,
Security) have to stay as they are.

[Changesets](https://github.com/changesets/changesets) records each
change as a file and versions packages from those files, but its
changelog doesn't fit as it stands. Version 3.2.0 writes `## X.Y.Z`,
with `### Major Changes`, `### Minor Changes`, and `### Patch Changes`
under it, into each package's own `CHANGELOG.md`. It versions only
packages in the pnpm workspace, never the root, and the API is Python,
outside the workspace.

## Decision

**A changeset for each pull request.** A PR that changes something a
reader of the changelog would notice adds a changeset under
`.changeset/` with `pnpm changeset`. The changeset names the product,
`delvemoar`, with a bump, and its body holds the entries under Keep a
Changelog's headings:

```md
---
"delvemoar": patch
---

### Fixed

- Web: below 1024px wide, screen readers read the home link as
  "DelveMoar Home". (#647)
```

Entries are written for users, as ADR 0006 asks. A PR with nothing to
note adds an empty changeset, with `pnpm changeset --empty`.

**Bumps follow the product's milestones.** A change is a `patch`. The
release that closes a phase carries one `minor` changeset that says so
(ADR 0004), and 1.0.0 is a `major`.

**A private package carries the version.** `packages/product` holds
only a `package.json`: the private package `delvemoar`, at the product
version. Changesets versions it (`privatePackages.version`) and
ignores the workspace's code packages, so a changeset can name only
the product. `VERSION` stays the file that builds read. The release
copies the new version into it, and CI checks that the two agree.

**CI checks every pull request.** A PR that changes `apps/` adds a
changeset, and an empty one counts. Every changeset holds its entries
under the six headings and nothing else. Dependabot's PRs are exempt.
The check is our own, since `changeset status` doesn't see changes to
the API.

**The release PR writes the changelog.** A script in `scripts/`
prepares the release PR, `chore(release): vX.Y.Z`:

1. It reads the release plan from `changeset status`.
2. It writes one `## [X.Y.Z] - YYYY-MM-DD` section above the last
   release. Each heading collects its entries from every changeset,
   sorted so that entries for the same app sit together, and headings
   with no entries are left out.
3. It copies the new version into `VERSION`.
4. It runs `changeset version`, which bumps `delvemoar` and deletes
   the changesets.

A maintainer opens the release PR by hand until #102 automates it. The
tag and the deploy follow ADR [0021](0021-one-branch-signed-tags.md).

**`CHANGELOG.md` keeps what is released.** Its format, sections,
heading form, and earlier sections stay as they are. `[Unreleased]`
stays as a heading, with one line that points at `.changeset/`.

## Considered alternatives

- **Edit `[Unreleased]`, as ADR 0006 has it.** No tooling, but
  parallel PRs collide in one list, and every release dates it by
  hand.
- **Changesets' own changelog.** No script of ours, but it groups
  entries by bump instead of by section, drops the brackets and the
  date from the heading, and with them the anchors that `Deprecation`
  links use, and writes into the package's directory instead of the
  root.
- **towncrier.** It writes Keep a Changelog sections from fragments
  natively. But the version is set by hand; it is a Python tool,
  outside the pnpm lockfile and the supply-chain settings that come
  with it; and #102 would have no release-PR flow to build on.
  changesets/action pushes through GitHub's API, which signs its
  commits and tags, so they pass a ruleset that requires signatures.
- **The web and MCP apps as a `fixed` group that carries the product
  version.** No placeholder package, but the API isn't in the
  workspace, so an API change would name a JavaScript app, and the
  apps' own versions (ADR 0004) would become the product's.
- **A CI check built on `changeset status`.** It passes a PR that
  changes only the API and has no changeset, since the API isn't a
  workspace package.

## Consequences

**Easier:**

- PRs no longer conflict in `CHANGELOG.md`, and a script assembles and
  dates each release's section.
- A missing entry fails CI instead of going missing from the release
  notes.
- The version follows from the changesets, and `VERSION` can't drift
  from it.

**Harder:**

- Every PR that touches `apps/` carries a changeset, an empty one when
  there is nothing to note. ADR 0006 turned down a check like this; an
  empty changeset is one command.
- The changelog script is ours to maintain, with tests like the other
  scripts.
- The sections inside a changeset are a convention that only our check
  enforces, and the `minor` changeset that closes a phase has to be
  added by hand.

**New constraints:**

- A changeset names only `delvemoar`. A new workspace package joins
  Changesets' `ignore` list.
- `VERSION` and `packages/product/package.json` change together, in
  the release PR.
- `[Unreleased]` holds no entries, and the script refuses to release
  while it does.

## Links

- [#604](https://github.com/iangoodnight/delve-moar/issues/604) — the
  issue this ADR was written under
- [#102](https://github.com/iangoodnight/delve-moar/issues/102) —
  automating the release PR and the tag
- ADR [0006](0006-changelog-convention.md) — the changelog convention
  this ADR supersedes; its format, its single root file, and `VERSION`
  carry over
- ADR [0004](0004-versioning-model.md) — the product version and its
  phase milestones
- ADR [0021](0021-one-branch-signed-tags.md) — the branch, the tag,
  and the deploy
- [`CONTRIBUTING.md`](../../CONTRIBUTING.md#changelog) — writing a
  changeset
- [Changesets](https://github.com/changesets/changesets)
- [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/)
