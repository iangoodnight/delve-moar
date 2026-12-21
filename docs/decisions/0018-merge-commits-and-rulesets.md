# 0018. Branch model: merge commits for every pull request, and a ruleset on each branch

- Status: superseded by 0021
- Date: 2026-12-07

## Context

ADR [0009](0009-branch-model.md) split the repository into `dev`, the
integration branch, and `main`, the release branch. It also described
the branch protection that enforces the model: six required checks on
`dev`, and linear history on `main`. The merge method was left to
`CONTRIBUTING.md`, which squash-merged feature and fix PRs into `dev`
and merged Release PRs with a merge commit.

By December 2026 the practice and the protection had drifted apart:

- Squashed Release PRs (v0.1.0, v0.1.2) cut `main` off from `dev`'s
  history, so the next release conflicted on `VERSION` and
  `CHANGELOG.md`, and their `Release vX.Y.Z` subjects failed
  commitlint on the back-merge. Release PRs have merged with a merge
  commit since, and the `release/*` path exists to recover from that
  divergence.
- A squash merge replaces a branch's signed commits with one new
  commit that GitHub writes and signs at merge time. The commitlint
  job lints the branch's commits, so the commit that lands on `dev` is
  one no check has seen.
- `dev` required three of its eight checks. `main` required none, so
  the main-branch guard only advised. `main` had a ruleset and a
  classic branch protection side by side, and the classic one let
  administrators bypass it. Linear history, which ADR 0009 called for
  on `main`, was not enforced, and it would forbid the merge commits
  Release PRs need.

## Decision

We keep ADR 0009's branch model:

- **`dev`** is the integration branch and the repository default.
  Every PR targets it, from a branch named
  `<type>/<issue-number>-<slug>`. `Closes #N` closes the issue when
  the PR merges into `dev`. Staging deploys from `dev` (ADR
  [0015](0015-staging-environment.md)).
- **`main`** is the release branch. It takes only Release PRs, from
  `dev` or a `release/*` branch, which the main-branch guard checks.
  Tags `vX.Y.Z` live on `main`; the push to `main` deploys the web
  app, and publishing a GitHub Release for the tag deploys the API.
- **Releases** follow the ritual in `CONTRIBUTING.md`: the version
  bump and the changelog dating land on `dev`, a Release PR merges
  `dev` into `main`, the merge commit is tagged and released, and a
  back-merge PR brings `main` back into `dev`.

We change how PRs merge and how both branches are protected:

- **Merge commits for every pull request.** Feature, fix, dependency,
  Release, and back-merge PRs all merge with a merge commit. Squash
  and rebase merging are turned off for the repository.
- **A ruleset on each branch, with no bypass.** Nobody bypasses either
  ruleset, administrators included.
  - `dev`, ruleset `default branch`: changes arrive through PRs only;
    every commit is signed; all eight checks pass on a branch that is
    up to date with `dev` (`API — lint + test`, `Web — lint + test`,
    `CLI — lint + test`, `MCP — lint + test`, `Shell — bats`,
    `Gen types — drift check`, `pre-commit hooks`, and
    `Lint commit messages`), reported by GitHub Actions; every review
    thread is resolved; and `dev` refuses force pushes and deletion.
  - `main`, ruleset `release branch`: the same rules, with the seven
    CI checks and `PRs to main must come from dev or release/*`. It
    replaces the classic branch protection.
- **The required checks follow CI.** A CI job that is added or renamed
  joins the rulesets' required checks in the same change.

## Considered alternatives

- **Squash feature PRs, and merge Release PRs with a merge commit.**
  The practice this replaces. It keeps `dev` at one commit per PR, but
  it trades each author's signature for GitHub's, lands a commit that
  no check has linted, and leaves two merge methods for a reviewer to
  keep apart.
- **Rebase merges.** A linear history, but GitHub re-creates the
  commits it rebases without their signatures, so a signature rule
  would block them.
- **An administrator bypass.** It would let a maintainer push a fix
  straight to a branch, or merge past a failing check. Any tool acting
  with a maintainer's credentials would get the same bypass. Switching
  a ruleset off for an emergency leaves a record in its history
  instead.
- **Linear history on `main`, as ADR 0009 had it.** It forbids the
  merge commits Release PRs need.

## Consequences

**Easier:**

- One merge method on both branches. The rule that a Release PR is
  never squashed can't be broken by a wrong click.
- Every commit on `dev` and `main` keeps its author's signature, and
  is the commit the commitlint job checked.
  `git log --first-parent dev` still reads as one merge per PR.
- With merge commits and a back-merge after each release, `main` stays
  an ancestor of `dev`, so the divergence that squashed releases
  caused can't recur.

**Harder:**

- Every commit on a branch lands on `dev` as it is, so branches have
  to stay clean.
- A PR must be up to date with its base before it merges. A Release PR
  waits for the previous release's back-merge to reach `dev`, and
  **Update branch** can't bring it up to date: that would push to
  `dev`, which takes only PRs.
- A contributor needs commit signing set up before opening a PR.

**New constraints:**

- A change to CI's jobs updates the rulesets in the same change. The
  end-to-end jobs planned in
  [#558](https://github.com/iangoodnight/delve-moar/issues/558) and
  [#559](https://github.com/iangoodnight/delve-moar/issues/559) are
  next.
- The only way around the rules in an emergency is to switch a ruleset
  off, and back on afterwards.

## Links

- [#561](https://github.com/iangoodnight/delve-moar/issues/561) — the
  issue this ADR was written under
- ADR [0009](0009-branch-model.md) — the branch model this ADR carries
  forward and supersedes
- ADR [0006](0006-changelog-convention.md) — the changelog convention;
  a release tags the Release PR's merge commit
- ADR [0015](0015-staging-environment.md) — staging, deployed from
  `dev`
- [`CONTRIBUTING.md`](../../CONTRIBUTING.md#pull-requests) — pull
  requests and the release ritual
- [GitHub: available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
