#!/usr/bin/env bash
# Stops a release unless GitHub vouches for its tag (#604, ADR 0021).
#
#   check_release_tag.sh <tag> <sha>
#
# Passes only when <tag> names the version in VERSION (as vX.Y.Z), is an
# annotated tag whose signature GitHub verifies, and points at <sha>, the
# commit to deploy. Rulesets check the signatures of commits, not of tags.
#
# The Deploy workflow runs it before anything deploys. By then the release is
# published, and its version can't be tagged again, so run it by hand first,
# once the tag is pushed (CONTRIBUTING.md, "Cutting a release").
#
# Run it from the root of the tagged commit's checkout. `gh` finds the
# repository there; it needs a login, or GH_TOKEN with read access.
set -euo pipefail

die() {
  echo "check_release_tag: error: $*" >&2
  exit 1
}

for tool in gh jq; do
  command -v "${tool}" >/dev/null 2>&1 || die "${tool} is required"
done

[[ $# -eq 2 ]] || die "usage: check_release_tag.sh <tag> <sha>"
readonly TAG="$1" SHA="$2"

[[ -f VERSION ]] || die "no VERSION file here; run it from the repository root"
version="$(<VERSION)"
[[ "${TAG}" == "v${version}" ]] \
  || die "${TAG} does not name the version in VERSION, ${version}"

ref="$(gh api "repos/{owner}/{repo}/git/ref/tags/${TAG}")" \
  || die "cannot read the tag ${TAG} from GitHub"
[[ "$(jq -r '.object.type' <<<"${ref}")" == tag ]] \
  || die "${TAG} is a lightweight tag, which has no signature; release tags are made with git tag -s"

tag="$(gh api "repos/{owner}/{repo}/git/tags/$(jq -r '.object.sha' <<<"${ref}")")" \
  || die "cannot read ${TAG}'s signature from GitHub"
[[ "$(jq -r '.verification.verified' <<<"${tag}")" == true ]] \
  || die "GitHub does not verify ${TAG}'s signature: $(jq -r '.verification.reason // "no reason given"' <<<"${tag}")"
target="$(jq -r '"\(.object.type) \(.object.sha)"' <<<"${tag}")"
[[ "${target}" == "commit ${SHA}" ]] \
  || die "${TAG} points at ${target}, not at commit ${SHA}"

echo "check_release_tag: GitHub verifies ${TAG}'s signature; it points at ${SHA:0:12}"
