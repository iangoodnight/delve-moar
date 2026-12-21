#!/usr/bin/env bats
#
# Unit tests for scripts/check_release_tag.sh, which stops a release whose tag
# GitHub can't verify (#604).
#
# Hermetic: `gh` is stubbed onto PATH, so nothing reaches GitHub. The stub logs
# each call and answers from two fixture files: the tag's ref, and the tag
# object that an annotated tag's ref points at.

setup() {
  PROJECT_ROOT="$(cd "$(dirname "${BATS_TEST_FILENAME}")/.." && pwd)"
  SCRIPT="${PROJECT_ROOT}/scripts/check_release_tag.sh"

  STUB_BIN="${BATS_TEST_TMPDIR}/bin"
  mkdir -p "${STUB_BIN}"
  export GH_LOG="${BATS_TEST_TMPDIR}/gh.log"
  export GH_REF="${BATS_TEST_TMPDIR}/ref.json"
  export GH_TAG="${BATS_TEST_TMPDIR}/tag.json"
  : >"${GH_LOG}"

  # GH_FAIL_ON, a glob over the path, makes matching calls fail as `gh api`
  # does on an HTTP error
  cat >"${STUB_BIN}/gh" <<'STUB'
#!/usr/bin/env bash
echo "gh $*" >>"${GH_LOG}"
# shellcheck disable=SC2254 # GH_FAIL_ON is a glob
case "$2" in
  ${GH_FAIL_ON:-}) echo "gh: Bad Gateway (HTTP 502)" >&2 && exit 1 ;;
  "repos/{owner}/{repo}/git/ref/tags/v1.2.3") cat "${GH_REF}" ;;
  "repos/{owner}/{repo}/git/tags/7a9000000000000000000000000000000000000b") cat "${GH_TAG}" ;;
  *) echo "gh: Not Found (HTTP 404)" >&2 && exit 1 ;;
esac
STUB
  chmod +x "${STUB_BIN}/gh"
  PATH="${STUB_BIN}:${PATH}"

  SHA=c0331700000000000000000000000000000000aa
  TAG_OBJECT=7a9000000000000000000000000000000000000b

  # a release checked out at its tag: signed, annotated, and named by VERSION
  cd "${BATS_TEST_TMPDIR}" || return 1
  echo "1.2.3" >VERSION
  ref tag "${TAG_OBJECT}"
  tag_object true valid commit "${SHA}"
}

# ref TYPE SHA: what the tag's ref points at
ref() {
  printf '{"ref":"refs/tags/v1.2.3","object":{"type":"%s","sha":"%s"}}\n' "$1" "$2" >"${GH_REF}"
}

# tag_object VERIFIED REASON TYPE SHA: the annotated tag
tag_object() {
  printf '{"tag":"v1.2.3","object":{"type":"%s","sha":"%s"},"verification":{"verified":%s,"reason":"%s"}}\n' \
    "$3" "$4" "$1" "$2" >"${GH_TAG}"
}

@test "a signed tag on the release's commit passes" {
  run bash "${SCRIPT}" v1.2.3 "${SHA}"
  [ "$status" -eq 0 ]
  [ "$output" = "check_release_tag: GitHub verifies v1.2.3's signature; it points at c03317000000" ]
  [ "$(cat "${GH_LOG}")" = "gh api repos/{owner}/{repo}/git/ref/tags/v1.2.3
gh api repos/{owner}/{repo}/git/tags/${TAG_OBJECT}" ]
}

@test "a lightweight tag is refused, and the message says how to sign one" {
  ref commit "${SHA}"
  run bash "${SCRIPT}" v1.2.3 "${SHA}"
  [ "$status" -eq 1 ]
  [ "$output" = "check_release_tag: error: v1.2.3 is a lightweight tag, which has no signature; release tags are made with git tag -s" ]
  [ "$(wc -l <"${GH_LOG}")" -eq 1 ]
}

@test "an annotated tag without a signature is refused" {
  tag_object false unsigned commit "${SHA}"
  run bash "${SCRIPT}" v1.2.3 "${SHA}"
  [ "$status" -eq 1 ]
  [ "$output" = "check_release_tag: error: GitHub does not verify v1.2.3's signature: unsigned" ]
}

@test "a signature from a key GitHub doesn't know is refused, with its reason" {
  tag_object false unknown_key commit "${SHA}"
  run bash "${SCRIPT}" v1.2.3 "${SHA}"
  [ "$status" -eq 1 ]
  [ "$output" = "check_release_tag: error: GitHub does not verify v1.2.3's signature: unknown_key" ]
}

@test "an answer that says nothing about the signature is refused" {
  printf '{"tag":"v1.2.3","object":{"type":"commit","sha":"%s"}}\n' "${SHA}" >"${GH_TAG}"
  run bash "${SCRIPT}" v1.2.3 "${SHA}"
  [ "$status" -eq 1 ]
  [ "$output" = "check_release_tag: error: GitHub does not verify v1.2.3's signature: no reason given" ]
}

@test "a signed tag on another commit is refused" {
  other=0ddba11000000000000000000000000000000000
  tag_object true valid commit "${other}"
  run bash "${SCRIPT}" v1.2.3 "${SHA}"
  [ "$status" -eq 1 ]
  [ "$output" = "check_release_tag: error: v1.2.3 points at commit ${other}, not at commit ${SHA}" ]
}

@test "a signed tag on something other than a commit is refused" {
  tag_object true valid tree "${SHA}"
  run bash "${SCRIPT}" v1.2.3 "${SHA}"
  [ "$status" -eq 1 ]
  [ "$output" = "check_release_tag: error: v1.2.3 points at tree ${SHA}, not at commit ${SHA}" ]
}

@test "a tag that doesn't name VERSION is refused before any request" {
  for tag in v1.2.4 1.2.3 v1.2 v1.2.3-rc.1; do
    run bash "${SCRIPT}" "${tag}" "${SHA}"
    [ "$status" -eq 1 ] || return 1
    [ "$output" = "check_release_tag: error: ${tag} does not name the version in VERSION, 1.2.3" ] || return 1
  done
  [ ! -s "${GH_LOG}" ]
}

@test "GitHub failing to answer stops the release" {
  GH_FAIL_ON="*/git/ref/*" run bash "${SCRIPT}" v1.2.3 "${SHA}"
  [ "$status" -eq 1 ]
  [ "${lines[1]}" = "check_release_tag: error: cannot read the tag v1.2.3 from GitHub" ]

  GH_FAIL_ON="*/git/tags/*" run bash "${SCRIPT}" v1.2.3 "${SHA}"
  [ "$status" -eq 1 ]
  [ "${lines[1]}" = "check_release_tag: error: cannot read v1.2.3's signature from GitHub" ]
}

@test "anything but a tag and a commit is refused before any request" {
  for args in "" "v1.2.3" "v1.2.3 ${SHA} extra"; do
    # shellcheck disable=SC2086 # split into the arguments
    run bash "${SCRIPT}" ${args}
    [ "$status" -eq 1 ] || return 1
    [ "$output" = "check_release_tag: error: usage: check_release_tag.sh <tag> <sha>" ] || return 1
  done
  [ ! -s "${GH_LOG}" ]
}

@test "a missing VERSION or tool is refused before any request" {
  PATH="${STUB_BIN}" run "${BASH}" "${SCRIPT}" v1.2.3 "${SHA}"
  [ "$status" -eq 1 ]
  [ "$output" = "check_release_tag: error: jq is required" ]

  rm VERSION
  run bash "${SCRIPT}" v1.2.3 "${SHA}"
  [ "$status" -eq 1 ]
  [ "$output" = "check_release_tag: error: no VERSION file here; run it from the repository root" ]
  [ ! -s "${GH_LOG}" ]
}
