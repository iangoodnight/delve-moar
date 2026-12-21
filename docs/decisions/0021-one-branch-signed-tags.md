# 0021. Branch model: one branch, `main`, and releases from signed tags

- Status: accepted
- Date: 2026-12-19

## Context

ADR [0018](0018-merge-commits-and-rulesets.md) kept two long-lived
branches. Pull requests merge into `dev`, and `main` takes only
Release PRs. A release is a version bump merged into `dev`, a Release
PR from `dev` into `main`, a tag on its merge commit, a GitHub
Release, and a back-merge PR from `main` into `dev`.

The second branch keeps merging apart from releasing, and tags now do
that on their own. The API deploys only when a GitHub Release is
published, and since v0.1.6 `GET /health` names the version and commit
that are running (#516). Since #514 the web deploys from the release
as well, after the API, and a push to `main` no longer builds it.
Nothing deploys to production from a push to a branch.

What the second branch still costs:

- Three PRs for every release, each through full CI on an up-to-date
  branch. v0.1.5 took #510 (the version bump on `dev`), #511 (`dev`
  into `main`), and #512 (the back-merge).
- Machinery that exists only for it: the main-branch guard workflow
  and its required check, a second ruleset, commitlint's skip for
  back-merges, and the `release/*` path for when the branches diverge.
- Rules learned the hard way. A Release PR can't use **Update
  branch**. A back-merge needs a throwaway head branch, since deleting
  head branches on merge once deleted `main` (v0.1.3). The CI
  concurrency fix in #515 was for the `dev` push and the Release PR
  running on the same commit.

Staging (ADR [0015](0015-staging-environment.md)) deploys the API from
`dev` by hand, while Vercel builds the staging web from every push to
`dev`. The staging web runs ahead of the staging API it calls until
someone deploys the API.

Releasing from one branch has to keep what two branches gave, and
close the gaps they left: a written way to ship a fix from a release
while unreleased work waits on `main`, staging deployed on every
merge, one ruleset that nobody bypasses, and signatures on both
commits and tags.

## Decision

**One long-lived branch.** `main` is the repository default and the
only long-lived branch. Every PR targets it from a branch named
`<type>/<issue-number>-<slug>`, and merges with a merge commit (ADR
0018). `main` holds unreleased work. What runs in production is the
latest release, which its tag and `/health` name.

**A release is a signed tag.** The release PR (ADR
[0022](0022-changesets-changelog.md)) merges into `main`. Its merge
commit gets a signed, annotated tag `vX.Y.Z`, and a GitHub Release is
published for the tag. Publishing deploys production:

1. The Deploy workflow stops unless GitHub reports the tag as
   annotated, with a verified signature.
2. It deploys the API and waits until `/health` names the tag's
   commit.
3. It deploys the web.

A merge into `main` deploys nothing to production. Immutable releases
are on, so the tag of a published release can't be moved or deleted.

**Staging follows `main`.** Every merge into `main` deploys staging in
production's order: the API, then `/health` on the staging domain,
then the web, as a Vercel preview of the same commit with
`staging.delvemoar.com` assigned to it. A deploy that starts while
another one runs waits for it to finish, in staging and in production
(#631).

**Hotfixes start from the tag.** When production needs a fix and
`main` holds work that can't ship yet:

1. Create `release/vX.Y.Z+1` from the tag `vX.Y.Z`.
2. Merge the fix into it through a PR, with its changeset. Staging can
   be deployed from the branch by hand to check it.
3. Merge a release PR into it, then tag and publish its merge commit
   as above.
4. Merge the release branch into `main` through a PR, which brings the
   fix, the changelog section, and the version to `main`.

**One ruleset, with no bypass.** One ruleset covers `main` and
`release/*`, and nobody bypasses it, administrators included. Changes
arrive through PRs merged with a merge commit; every commit is signed;
every required check passes on a branch that is up to date with its
base; every review thread is resolved; and the branches refuse force
pushes and deletion. Checks are not enforced when a branch is created,
so a release branch can start at a tag's commit. The required checks
follow CI, as ADR 0018 has it.

**What goes away.** `dev`; the Release PR and the back-merge; the
main-branch guard and its check; the second ruleset; commitlint's skip
for back-merges; and the recovery path through `release/*`.

## Considered alternatives

- **Keep `dev` and `main` (ADR 0018).** It keeps merging apart from
  releasing, which the tags already do, at the cost of two more PRs
  per release and the machinery above.
- **Cherry-pick a hotfix onto a branch from the tag, and tag it there
  without PRs.** Fewer steps, but the patch's commits skip review and
  CI, and its version and changelog section have to be carried back to
  `main` by hand.
- **Let Vercel build staging from `main`.** No workflow code, but
  Vercel builds every push to its production branch as production, so
  `main` would have to stop being that branch, and Vercel's
  documentation describes no way to turn production tracking off. The
  staging web would also go live ahead of the staging API on every
  merge.
- **Sign tags by convention.** The release steps would say
  `git tag -s`, and nothing would check it. Rulesets verify the
  signatures of commits, not of tags, and every tag up to v0.1.6 is a
  lightweight tag, with no signature at all.
- **A tag ruleset to lock `v*` tags.** It stops a tag from moving, but
  it is a second ruleset, and immutable releases lock a published
  release's tag without one.

## Consequences

**Easier:**

- A release is one PR, a tag, and a GitHub Release, and nothing merges
  back.
- No PR waits for a back-merge before it can be brought up to date,
  and one ruleset replaces two.
- Staging deploys every merge the way production deploys a release, so
  a release has gone through the same steps before it is tagged.

**Harder:**

- `main` is not what runs in production; the latest release's tag and
  `/health` say what does.
- A hotfix while `main` holds unreleased work takes a release branch
  and two more PRs. Release branches stay, since the ruleset refuses
  to delete them.
- Cutting a release needs a signing key that GitHub verifies for tags,
  as it does for commits.

**New constraints:**

- A release tag is signed and annotated, or it doesn't deploy.
- A released version is never tagged again. A bad release is followed
  by a new version.
- The `staging` environment accepts `main` and `release/*`. The
  `production` environment accepts only `v*` tags, and administrators
  can't bypass it.

## Links

- [#604](https://github.com/iangoodnight/delve-moar/issues/604) — the
  issue this ADR was written under
- [#514](https://github.com/iangoodnight/delve-moar/issues/514) — the
  web deploys from the release, after the API
- [#631](https://github.com/iangoodnight/delve-moar/issues/631) — a
  running deploy finishes before the next one starts
- ADR [0018](0018-merge-commits-and-rulesets.md) — the two-branch
  model this ADR supersedes; its merge commits and its ruleset's rules
  carry over
- ADR [0015](0015-staging-environment.md) — the staging environment,
  which now deploys from `main` on every merge
- ADR [0022](0022-changesets-changelog.md) — changesets, the
  changelog, and the release PR
- [`CONTRIBUTING.md`](../../CONTRIBUTING.md#branch-model) — branches,
  pull requests, and cutting a release
- [GitHub: immutable releases](https://docs.github.com/en/code-security/supply-chain-security/understanding-your-software-supply-chain/immutable-releases)
- [GitHub: available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
