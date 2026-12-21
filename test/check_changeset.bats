#!/usr/bin/env bats
#
# Unit tests for scripts/check_changeset.mjs, the "Changeset — check" job
# (#604, ADR 0022).
#
# Each test builds a scratch git repository shaped like this one: a workspace
# with an app, a package, and the product package, a base branch `main`, and a
# pull request's branch off it. The check compares the two, as CI does.

setup() {
  PROJECT_ROOT="$(cd "$(dirname "${BATS_TEST_FILENAME}")/.." && pwd)"
  SCRIPT="${PROJECT_ROOT}/scripts/check_changeset.mjs"

  REPO="${BATS_TEST_TMPDIR}/repo"
  mkdir -p "${REPO}"
  cd "${REPO}" || return 1
  git init -q -b main
  mkdir -p .changeset apps/web packages/api-types packages/product docs
  cat >pnpm-workspace.yaml <<'YAML'
packages:
  - 'apps/web'
  - 'packages/*'
YAML
  echo '{ "name": "@delve-moar/web", "private": true }' >apps/web/package.json
  echo '{ "name": "@delve-moar/api-types", "private": true }' >packages/api-types/package.json
  echo '{ "name": "delvemoar", "version": "0.1.6", "private": true }' >packages/product/package.json
  echo "0.1.6" >VERSION
  changelog "## [0.1.6] - 2026-12-14"
  echo '{ "ignore": ["@delve-moar/api-types", "@delve-moar/web"] }' >.changeset/config.json
  echo "# Changesets" >.changeset/README.md
  echo "export const app = 1;" >apps/web/index.ts
  echo "# Guide" >docs/guide.md
  commit "base"
  git switch -q -c feature
}

commit() {
  git add -A
  git -c user.name=test -c user.email=test@example.invalid -c commit.gpgsign=false \
    commit -q -m "$1"
}

# changelog <heading>...: CHANGELOG.md with these releases
changelog() {
  { printf '# Changelog\n\n## [Unreleased]\n' && printf '\n%s\n' "$@"; } >CHANGELOG.md
}

# release <version>: VERSION and the product package at that version
release() {
  echo "$1" >VERSION
  echo "{ \"name\": \"delvemoar\", \"version\": \"$1\", \"private\": true }" >packages/product/package.json
}

# add_changeset <id> <frontmatter line, or ""> <body>
add_changeset() {
  {
    echo "---"
    if [[ -n "$2" ]]; then echo "$2"; fi
    echo "---"
    echo
    printf '%s\n' "$3"
  } >".changeset/$1.md"
}

change_app() {
  echo "export const app = 2;" >apps/web/index.ts
}

@test "passes a pull request that changes apps/ and adds a changeset" {
  change_app
  add_changeset fix '"delvemoar": patch' '### Fixed

- Web: a fix. (#1)'
  commit "fix"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"the pull request changes apps/ and adds .changeset/fix.md"* ]]
  [[ "${output}" == *"1 changeset(s) in .changeset/, delvemoar at 0.1.6"* ]]
}

# `{}` is the frontmatter `pnpm changeset --empty` writes
@test "an empty changeset counts" {
  change_app
  add_changeset nothing-to-note '{}' ''
  commit "refactor"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"adds .changeset/nothing-to-note.md"* ]]
}

@test "an empty changeset written by hand, with no frontmatter lines, counts" {
  change_app
  add_changeset nothing-to-note '' ''
  commit "refactor"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"adds .changeset/nothing-to-note.md"* ]]
}

@test "fails a pull request that changes apps/ without a changeset" {
  change_app
  commit "fix"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"changes apps/ but adds no changeset; run \`pnpm changeset\`, or \`pnpm changeset --empty\`"* ]]
}

@test "needs no changeset when nothing in apps/ changes" {
  echo "More." >>docs/guide.md
  commit "docs"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"changes nothing in apps/, so it needs no changeset"* ]]
}

@test "lets Dependabot's pull requests change apps/ without one" {
  change_app
  commit "chore(deps): bump"

  run node "${SCRIPT}" --base main --author 'dependabot[bot]'
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"is Dependabot's, so it needs no changeset"* ]]
}

@test "lets a hotfix's release into main without one" {
  change_app
  release 0.1.7
  changelog "## [0.1.7] - 2026-12-21" "## [0.1.6] - 2026-12-14"
  commit "chore(release): v0.1.7"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 0 ]
  grep -q "changes apps/ and brings 0.1.7, whose entries are in CHANGELOG.md" <<<"${output}"
}

@test "a new VERSION without its changelog section is no release" {
  change_app
  release 0.1.7
  commit "fix"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  grep -q "changes apps/ but adds no changeset" <<<"${output}"
}

@test "editing a changeset that is already there is not adding one" {
  git switch -q main
  add_changeset earlier '"delvemoar": patch' '### Fixed

- Web: an earlier fix. (#2)'
  commit "earlier"
  git switch -q -c reworded
  change_app
  add_changeset earlier '"delvemoar": patch' '### Fixed

- Web: an earlier fix, reworded. (#2)'
  commit "reword"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"changes apps/ but adds no changeset"* ]]
}

@test "fails a changeset that bumps another package" {
  change_app
  add_changeset web '"@delve-moar/web": patch' '### Fixed

- Web: a fix. (#3)'
  commit "fix"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  [[ "${output}" == *".changeset/web.md: may bump only delvemoar, not @delve-moar/web"* ]]
}

@test "fails a frontmatter line that is not a bump" {
  change_app
  add_changeset huge '"delvemoar": huge' '### Fixed

- Web: a fix. (#4)'
  commit "fix"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  [[ "${output}" == *'.changeset/huge.md: frontmatter line "delvemoar": huge must read "<package>": patch, minor, or major'* ]]
}

@test "fails {} beside a bump, which Changesets cannot read" {
  change_app
  add_changeset mixed $'{}\n"delvemoar": patch' '### Fixed

- Web: a fix. (#1)'
  commit "fix"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  [[ "${output}" == *'.changeset/mixed.md: frontmatter line {} must read'* ]]
}

@test "fails a heading that Keep a Changelog does not have" {
  change_app
  add_changeset odd '"delvemoar": patch' '### Improved

- Web: something. (#5)'
  commit "fix"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  [[ "${output}" == *'.changeset/odd.md: "### Improved" is not one of ### Added'* ]]
}

@test "fails text outside an entry" {
  change_app
  add_changeset stray '"delvemoar": patch' 'A summary first.

### Fixed

- Web: a fix. (#6)'
  commit "fix"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  [[ "${output}" == *".changeset/stray.md: text outside an entry"*"A summary first."* ]]
}

@test "fails a changeset that bumps the product but says nothing" {
  change_app
  add_changeset bare '"delvemoar": patch' ''
  commit "fix"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  [[ "${output}" == *".changeset/bare.md: bumps delvemoar but holds no entries"* ]]
}

@test "fails entries in a changeset that bumps nothing" {
  change_app
  add_changeset unbumped '' '### Fixed

- Web: a fix. (#7)'
  commit "fix"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  [[ "${output}" == *".changeset/unbumped.md: holds entries but bumps nothing"* ]]
}

@test "fails when VERSION and the product package disagree" {
  echo "0.1.5" >VERSION
  commit "drift"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"VERSION says 0.1.5, but packages/product/package.json says 0.1.6"* ]]
}

@test "fails a workspace package left out of the ignore list" {
  mkdir -p packages/new
  echo '{ "name": "@delve-moar/new", "private": true }' >packages/new/package.json
  commit "new package"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"ignore list leaves out @delve-moar/new"* ]]
}

@test "reports every problem at once" {
  echo "0.1.5" >VERSION
  change_app
  add_changeset odd '"delvemoar": patch' '### Improved

- Web: something. (#8)'
  commit "several"

  run node "${SCRIPT}" --base main
  [ "${status}" -eq 1 ]
  [ "$(grep -c '^check_changeset: error:' <<<"${output}")" -eq 2 ]
  [[ "${output}" == *"VERSION says 0.1.5"* ]]
  [[ "${output}" == *'"### Improved" is not one of'* ]]
}

@test "needs --base, and a base git can find" {
  run node "${SCRIPT}"
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"--base names the pull request's base"* ]]

  run node "${SCRIPT}" --base nowhere
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"\`git diff --name-status --no-renames nowhere...HEAD\` failed"* ]]
}
