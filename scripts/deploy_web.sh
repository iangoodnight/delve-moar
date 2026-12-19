#!/usr/bin/env bash
# Deploys the web app to Vercel from one Git commit, through Vercel's REST API,
# and waits until the deployment is live (#514).
#
# Vercel clones and builds the commit itself, as it does for a push, so the
# release workflow needs no Vercel CLI: the job that holds the token runs only
# curl and jq. The production deploy names the release tag and its commit;
# this script fails, and cancels the build, if Vercel builds any other commit.
#
#   deploy_web.sh check
#       Confirms the token can read the project. The release runs it before
#       the API deploys, so a bad token stops the release while nothing has
#       changed.
#   deploy_web.sh deploy [--production] <ref> <sha>
#       Builds <sha> (from the branch or tag <ref>) and waits until it is
#       ready: a preview by default, or the production site with --production.
#
# Environment:
#   VERCEL_TOKEN          a Vercel access token for the web project
#   VERCEL_TEAM_ID        the Vercel team that owns the project
#   VERCEL_PROJECT_ID     the web project
#   GITHUB_REPOSITORY_ID  this repository's numeric GitHub id (deploy only; set
#                         on Actions runners; locally:
#                         gh api repos/iangoodnight/delve-moar --jq .id)
#
# The release workflow (.github/workflows/deploy.yml) runs both commands. Run
# by hand, a preview deploy is safe: previews sit behind Vercel's deployment
# protection. See docs/deploy.md.
set -euo pipefail

readonly VERCEL_API="https://api.vercel.com"

# seconds; overridable for tests
DEPLOY_WEB_TIMEOUT="${DEPLOY_WEB_TIMEOUT:-1200}"
DEPLOY_WEB_INTERVAL="${DEPLOY_WEB_INTERVAL:-10}"
# how long a ready production build may take to start serving
DEPLOY_WEB_PROMOTE_GRACE="${DEPLOY_WEB_PROMOTE_GRACE:-120}"

die() {
  echo "deploy_web: error: $*" >&2
  exit 1
}

usage() {
  die "usage: deploy_web.sh check
       deploy_web.sh deploy [--production] <ref> <sha>"
}

require_tools() {
  local tool
  for tool in curl jq; do
    command -v "${tool}" >/dev/null 2>&1 || die "${tool} is required"
  done
}

# The ids go into URLs, so anything but letters, digits, _ and - is refused.
require_env() {
  local name
  for name in "$@"; do
    [[ -n "${!name:-}" ]] || die "${name} is unset"
  done
  [[ "${VERCEL_TEAM_ID}" =~ ^[A-Za-z0-9_-]+$ ]] \
    || die "VERCEL_TEAM_ID has unexpected characters"
  [[ "${VERCEL_PROJECT_ID}" =~ ^[A-Za-z0-9_-]+$ ]] \
    || die "VERCEL_PROJECT_ID has unexpected characters"
}

# api METHOD PATH [JSON_BODY]: prints the response body. The token reaches curl
# through a file descriptor, never its arguments, so it stays out of process
# listings. Only reads are retried: a retried create could start a second build.
api() {
  local method="$1" path="$2" body="${3:-}"
  local -a args=(--silent --show-error --fail-with-body
    --connect-timeout 10 --max-time 30 --request "${method}")
  if [[ "${method}" == GET ]]; then
    args+=(--retry 3 --retry-delay 2)
  fi
  if [[ -n "${body}" ]]; then
    args+=(--header "Content-Type: application/json" --data "${body}")
  fi

  local response status=0
  response="$(curl "${args[@]}" \
    --header @<(printf 'Authorization: Bearer %s\n' "${VERCEL_TOKEN}") \
    "${VERCEL_API}${path}")" || status=$?
  if ((status != 0)); then
    local message
    message="$(jq -r '.error.message // empty' <<<"${response}" 2>/dev/null || true)"
    echo "deploy_web: ${method} ${path%%\?*} failed (curl exit ${status})${message:+: ${message}}" >&2
    return 1
  fi
  printf '%s\n' "${response}"
}

project_name() {
  local project name
  project="$(api GET "/v9/projects/${VERCEL_PROJECT_ID}?teamId=${VERCEL_TEAM_ID}")" \
    || die "cannot read the Vercel project; check VERCEL_TOKEN and the ids"
  name="$(jq -r '.name // empty' <<<"${project}")"
  [[ -n "${name}" ]] || die "the Vercel project came back without a name"
  printf '%s\n' "${name}"
}

check() {
  require_env VERCEL_TOKEN VERCEL_TEAM_ID VERCEL_PROJECT_ID
  local name
  name="$(project_name)"
  echo "deploy_web: the token can read the Vercel project ${name}"
}

# Best effort: the caller is already failing.
cancel() {
  if api PATCH "/v12/deployments/$1/cancel?teamId=${VERCEL_TEAM_ID}" >/dev/null; then
    echo "deploy_web: cancelled deployment $1" >&2
  else
    echo "deploy_web: could not cancel deployment $1; cancel it in the Vercel dashboard" >&2
  fi
}

# Fails closed: a production build must not go live before its commit is known.
confirm_commit() {
  local id="$1" sha="$2" deployment built
  deployment="$(api GET "/v13/deployments/${id}?teamId=${VERCEL_TEAM_ID}&withGitRepoInfo=true")" || {
    cancel "${id}"
    die "cannot read deployment ${id} to confirm its commit"
  }
  built="$(jq -r '.gitSource.sha // .meta.githubCommitSha // empty' <<<"${deployment}")"
  if [[ -z "${built}" ]]; then
    cancel "${id}"
    die "cannot confirm which commit deployment ${id} builds"
  fi
  if [[ "${built}" != "${sha}" ]]; then
    cancel "${id}"
    die "deployment ${id} builds ${built}, not ${sha}"
  fi
}

# Waits for a preview to be READY, or for a production build to be READY and
# serving: readySubstate PROMOTED or, where Vercel reports no substate, its
# aliases assigned.
wait_until_live() {
  local id="$1" target="$2"
  local deadline=$((SECONDS + DEPLOY_WEB_TIMEOUT))
  local promote_deadline="" last="" deployment state substate

  while :; do
    deployment="$(api GET "/v13/deployments/${id}?teamId=${VERCEL_TEAM_ID}")" \
      || die "cannot read deployment ${id}"
    state="$(jq -r '.readyState // empty' <<<"${deployment}")"
    substate="$(jq -r '.readySubstate // empty' <<<"${deployment}")"
    if [[ "${state}/${substate}" != "${last}" ]]; then
      echo "deploy_web: ${state:-unknown}${substate:+ (${substate})}"
      last="${state}/${substate}"
    fi

    case "${state}" in
      READY)
        [[ "${target}" == production ]] || return 0
        [[ "${substate}" == PROMOTED ]] && return 0
        local alias_error
        alias_error="$(jq -r '.aliasError.message // empty' <<<"${deployment}")"
        [[ -z "${alias_error}" ]] \
          || die "deployment ${id} is ready, but its domains were not assigned: ${alias_error}"
        if [[ -z "${substate}" && "$(jq -r '.aliasAssigned' <<<"${deployment}")" == true ]]; then
          return 0
        fi
        if [[ -z "${promote_deadline}" ]]; then
          promote_deadline=$((SECONDS + DEPLOY_WEB_PROMOTE_GRACE))
        fi
        if ((SECONDS >= promote_deadline)); then
          die "deployment ${id} is ready but not serving production (${substate:-no substate}); if it is STAGED, auto-assign of custom production domains is off: promote it in the Vercel dashboard"
        fi
        ;;
      ERROR | CANCELED | BLOCKED)
        die "deployment ${id} ended ${state}: $(jq -r '.errorMessage // .errorCode // "no reason given"' <<<"${deployment}")"
        ;;
    esac

    if ((SECONDS >= deadline)); then
      die "deployment ${id} is still ${state:-unknown} after ${DEPLOY_WEB_TIMEOUT}s"
    fi
    sleep "${DEPLOY_WEB_INTERVAL}"
  done
}

deploy() {
  local target=preview
  if [[ "${1:-}" == --production ]]; then
    target=production
    shift
  fi
  [[ $# -eq 2 ]] || usage
  local ref="$1" sha="$2"
  [[ "${sha}" =~ ^[0-9a-f]{40}$ ]] || die "not a full commit SHA: ${sha}"
  require_env VERCEL_TOKEN VERCEL_TEAM_ID VERCEL_PROJECT_ID GITHUB_REPOSITORY_ID
  [[ "${GITHUB_REPOSITORY_ID}" =~ ^[0-9]+$ ]] \
    || die "GITHUB_REPOSITORY_ID is not a number"

  local name body created id
  name="$(project_name)"
  body="$(jq -n -c \
    --arg name "${name}" \
    --arg project "${VERCEL_PROJECT_ID}" \
    --arg repo "${GITHUB_REPOSITORY_ID}" \
    --arg ref "${ref}" \
    --arg sha "${sha}" \
    --arg target "${target}" \
    '{name: $name, project: $project,
      gitSource: {type: "github", repoId: $repo, ref: $ref, sha: $sha}}
     + (if $target == "production" then {target: "production"} else {} end)')"
  created="$(api POST "/v13/deployments?teamId=${VERCEL_TEAM_ID}&forceNew=1&skipAutoDetectionConfirmation=1" "${body}")" \
    || die "Vercel did not create the deployment"
  id="$(jq -r '.id // empty' <<<"${created}")"
  [[ -n "${id}" ]] || die "Vercel's answer named no deployment"
  echo "deploy_web: ${target} deployment ${id} of ${ref} at ${sha:0:12}"
  echo "deploy_web: inspect at $(jq -r '.inspectorUrl // "the Vercel dashboard"' <<<"${created}")"

  confirm_commit "${id}" "${sha}"
  wait_until_live "${id}" "${target}"

  local host
  host="$(jq -r '.url // empty' <<<"${created}")"
  if [[ "${target}" == production ]]; then
    echo "deploy_web: deployment ${id} serves production"
  else
    echo "deploy_web: deployment ${id} is ready${host:+ at https://${host}}"
  fi
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
    echo "Web: ${target} deployment \`${id}\` of \`${ref}\` at ${sha:0:12}" >>"${GITHUB_STEP_SUMMARY}"
  fi
}

main() {
  require_tools
  local cmd="${1:-}"
  shift || true
  case "${cmd}" in
    check) check "$@" ;;
    deploy) deploy "$@" ;;
    *) usage ;;
  esac
}

main "$@"
