#!/usr/bin/env bats
#
# Unit tests for scripts/release_version.mjs, which prepares the release PR
# (#604, ADR 0022).
#
# Hermetic: `changeset` is stubbed onto PATH. Its `status` answers the release
# plan Changesets would build from the scratch repository's .changeset/ files,
# and its `version` bumps the product package and deletes the changesets, as
# Changesets does. Every call is logged; CHANGESET_FAIL_ON makes one fail.

setup() {
  PROJECT_ROOT="$(cd "$(dirname "${BATS_TEST_FILENAME}")/.." && pwd)"
  SCRIPT="${PROJECT_ROOT}/scripts/release_version.mjs"

  STUB_BIN="${BATS_TEST_TMPDIR}/bin"
  mkdir -p "${STUB_BIN}"
  export CHANGESET_LOG="${BATS_TEST_TMPDIR}/changeset.log"
  : >"${CHANGESET_LOG}"

  cat >"${STUB_BIN}/changeset" <<'STUB'
#!/usr/bin/env bash
echo "changeset $*" >>"${CHANGESET_LOG}"
if [[ -n "${CHANGESET_FAIL_ON:-}" && "$1" == "${CHANGESET_FAIL_ON}" ]]; then
  echo "🦋  error something went wrong" >&2
  exit 1
fi
case "$1" in
  status) node "${BATS_TEST_TMPDIR}/plan.mjs" "${2#--output=}" ;;
  version) node "${BATS_TEST_TMPDIR}/plan.mjs" --version ;;
esac
STUB
  chmod +x "${STUB_BIN}/changeset"
  export PATH="${STUB_BIN}:${PATH}"

  # what Changesets does with .changeset/: each file's frontmatter bumps
  # packages, its body is the summary, and the biggest bump sets the version
  cat >"${BATS_TEST_TMPDIR}/plan.mjs" <<'JS'
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const manifest = "packages/product/package.json";
const product = JSON.parse(readFileSync(manifest, "utf8"));
const order = ["patch", "minor", "major"];
const files = readdirSync(".changeset").filter((f) => f.endsWith(".md") && f !== "README.md");
const changesets = files.sort().map((file) => {
  const [, front, body] = readFileSync(`.changeset/${file}`, "utf8").match(/^---\n([\s\S]*?)---\n([\s\S]*)$/);
  const releases = [...front.matchAll(/^"([^"]+)": (\w+)$/gm)].map(([, name, type]) => ({ name, type }));
  return { id: file.slice(0, -3), summary: body.trim(), releases };
});
const bumps = new Map();
for (const { releases } of changesets) {
  for (const { name, type } of releases) {
    if (order.indexOf(type) > order.indexOf(bumps.get(name))) bumps.set(name, type);
  }
}
const releases = [...bumps].map(([name, type]) => {
  const oldVersion = name === product.name ? product.version : "0.0.0";
  const [major, minor, patch] = oldVersion.split(".").map(Number);
  const newVersion = { major: `${major + 1}.0.0`, minor: `${major}.${minor + 1}.0`, patch: `${major}.${minor}.${patch + 1}` }[type];
  return { name, type, oldVersion, newVersion };
});
if (process.argv[2] === "--version") {
  const release = releases.find((r) => r.name === product.name);
  if (release) writeFileSync(manifest, `${JSON.stringify({ ...product, version: release.newVersion }, null, 2)}\n`);
  for (const file of files) rmSync(`.changeset/${file}`);
} else {
  writeFileSync(process.argv[2], JSON.stringify({ changesets, releases }));
}
JS

  REPO="${BATS_TEST_TMPDIR}/repo"
  mkdir -p "${REPO}/.changeset" "${REPO}/packages/product"
  cd "${REPO}" || return 1
  echo "0.1.6" >VERSION
  echo '{ "name": "delvemoar", "version": "0.1.6", "private": true }' >packages/product/package.json
  cat >CHANGELOG.md <<'MD'
# Changelog

All notable changes are recorded here.

## [Unreleased]

Entries for the next release are changesets in `.changeset/`.

## [0.1.6] - 2026-12-14

### Fixed

- Web: an earlier fix. (#1)
MD
  cp CHANGELOG.md "${BATS_TEST_TMPDIR}/CHANGELOG.before"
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

untouched() {
  cmp -s CHANGELOG.md "${BATS_TEST_TMPDIR}/CHANGELOG.before"
  [ "$(cat VERSION)" = "0.1.6" ]
  grep -q '"version": "0.1.6"' packages/product/package.json
  [ "$(grep -c "^changeset version" "${CHANGESET_LOG}")" -eq 0 ]
}

@test "writes the changesets as one section above the last release" {
  add_changeset a-web-fix '"delvemoar": patch' '### Fixed

- Web: the export link works again. (#12)'
  add_changeset b-api-list '"delvemoar": patch' '### Added

- API: a new endpoint lists the campaigns
  an account runs. (#11)

### Fixed

- API: a fix. (#10)'
  add_changeset nothing-to-note '' ''

  run node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"delvemoar 0.1.6 -> 0.1.7, dated 2026-12-21"* ]]
  diff -u - CHANGELOG.md <<'MD'
# Changelog

All notable changes are recorded here.

## [Unreleased]

Entries for the next release are changesets in `.changeset/`.

## [0.1.7] - 2026-12-21

### Added

- API: a new endpoint lists the campaigns
  an account runs. (#11)

### Fixed

- API: a fix. (#10)
- Web: the export link works again. (#12)

## [0.1.6] - 2026-12-14

### Fixed

- Web: an earlier fix. (#1)
MD
  [ "$(cat VERSION)" = "0.1.7" ]
  grep -q '"version": "0.1.7"' packages/product/package.json
  [ -z "$(ls .changeset)" ]
  [ "$(cut -d' ' -f2 "${CHANGESET_LOG}" | paste -sd' ' -)" = "status version" ]
}

@test "keeps the bump the changesets ask for" {
  add_changeset phase '"delvemoar": minor' '### Added

- Web: the last feature of the phase. (#20)'

  run node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 0 ]
  grep -qx '## \[0.2.0\] - 2026-12-21' CHANGELOG.md
  [ "$(cat VERSION)" = "0.2.0" ]
}

@test "an entry of several paragraphs makes its list loose" {
  add_changeset long '"delvemoar": patch' '### Changed

- API: one change.

  With a second paragraph. (#31)
- Web: another change. (#30)'

  run node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 0 ]
  grep -A6 '^### Changed' CHANGELOG.md | diff -u - <(printf '%s\n' '### Changed' '' '- API: one change.' '' '  With a second paragraph. (#31)' '' '- Web: another change. (#30)')
}

@test "dates the section today by default" {
  add_changeset fix '"delvemoar": patch' '### Fixed

- Web: a fix. (#40)'

  run node "${SCRIPT}"
  [ "${status}" -eq 0 ]
  grep -qx "## \[0.1.7\] - $(date +%F)" CHANGELOG.md
}

@test "refuses a changeset that bumps another package" {
  add_changeset web-only '"@delve-moar/web": patch' '### Fixed

- Web: a fix. (#50)'

  run node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"may bump only delvemoar, not @delve-moar/web"* ]]
  untouched
}

@test "refuses a heading that Keep a Changelog does not have" {
  add_changeset odd '"delvemoar": patch' '### Improved

- Web: something. (#51)'

  run node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 1 ]
  [[ "${output}" == *'.changeset/odd.md: "### Improved" is not one of ### Added'* ]]
  untouched
}

@test "refuses text outside an entry" {
  add_changeset stray '"delvemoar": patch' '### Fixed

- Web: a fix. (#52)

A paragraph that belongs to no entry.'

  run node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 1 ]
  [[ "${output}" == *".changeset/stray.md: text outside an entry"*"A paragraph that belongs to no entry."* ]]
  untouched
}

@test "refuses entries in a changeset that bumps nothing" {
  add_changeset unbumped '' '### Fixed

- Web: a fix. (#53)'
  add_changeset fix '"delvemoar": patch' '### Fixed

- API: a fix. (#54)'

  run node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 1 ]
  [[ "${output}" == *'.changeset/unbumped.md: holds entries but bumps nothing'* ]]
  untouched
}

@test "refuses to release while [Unreleased] holds entries" {
  cat >CHANGELOG.md <<'MD'
# Changelog

## [Unreleased]

### Fixed

- Web: written the old way. (#55)

## [0.1.6] - 2026-12-14

### Fixed

- Web: an earlier fix. (#1)
MD
  cp CHANGELOG.md "${BATS_TEST_TMPDIR}/CHANGELOG.before"
  add_changeset fix '"delvemoar": patch' '### Fixed

- API: a fix. (#56)'

  run node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"[Unreleased] in CHANGELOG.md still holds entries"* ]]
  untouched
}

@test "refuses a release with nothing to note" {
  add_changeset bare '"delvemoar": patch' ''

  run node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"the changesets hold no entries"* ]]
  untouched
}

@test "refuses when no changeset bumps the product" {
  add_changeset nothing-to-note '' ''

  run node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"no changeset bumps delvemoar, so there is nothing to release"* ]]
  untouched
}

@test "refuses a version the changelog already has" {
  cat >CHANGELOG.md <<'MD'
# Changelog

## [Unreleased]

Entries for the next release are changesets in `.changeset/`.

## [0.1.7] - 2026-12-20

### Fixed

- Web: released already. (#57)

## [0.1.6] - 2026-12-14

### Fixed

- Web: an earlier fix. (#1)
MD
  cp CHANGELOG.md "${BATS_TEST_TMPDIR}/CHANGELOG.before"
  add_changeset fix '"delvemoar": patch' '### Fixed

- API: a fix. (#58)'

  run node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"CHANGELOG.md already has a section for 0.1.7"* ]]
  untouched
}

@test "refuses when VERSION disagrees with the product package" {
  echo "0.1.5" >VERSION
  add_changeset fix '"delvemoar": patch' '### Fixed

- API: a fix. (#59)'

  run node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"VERSION says 0.1.5, but delvemoar is at 0.1.6"* ]]
  [ "$(grep -c "^changeset version" "${CHANGESET_LOG}")" -eq 0 ]
}

@test "refuses a date that is not YYYY-MM-DD" {
  add_changeset fix '"delvemoar": patch' '### Fixed

- API: a fix. (#60)'

  run node "${SCRIPT}" --date 2026-02-30
  [ "${status}" -eq 1 ]
  [[ "${output}" == *'--date takes a date as YYYY-MM-DD, not "2026-02-30"'* ]]
  run node "${SCRIPT}" --date
  [ "${status}" -eq 1 ]
  [ ! -s "${CHANGESET_LOG}" ]
}

@test "writes nothing when changeset version fails" {
  add_changeset fix '"delvemoar": patch' '### Fixed

- API: a fix. (#61)'

  run env CHANGESET_FAIL_ON=version node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"\`changeset version\` exited with 1"* ]]
  cmp -s CHANGELOG.md "${BATS_TEST_TMPDIR}/CHANGELOG.before"
  [ "$(cat VERSION)" = "0.1.6" ]
}

@test "says how to run it when the Changesets CLI is missing" {
  run env PATH="$(dirname "$(command -v node)"):/usr/bin:/bin" node "${SCRIPT}" --date 2026-12-21
  [ "${status}" -eq 1 ]
  [[ "${output}" == *"run this as \`pnpm release:version\`"* ]]
}
