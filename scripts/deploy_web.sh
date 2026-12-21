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
#       A preview that Vercel builds for production is cancelled.
#   deploy_web.sh alias <sha> <host>
#       Finds the newest preview of <sha>, waits until it is ready, and assigns
#       it <host>, which may be a wildcard (*.example.com). Staging's build gets
#       staging.delvemoar.com this way (#604), and each pull request's preview,
#       which Vercel's GitHub integration builds, gets
#       pr-<number>.staging.delvemoar.com, a host the staging API trusts (#664).
#   deploy_web.sh unalias <host>
#       Takes <host> off whichever deployment of this project has it. A host
#       that is not assigned counts as done.
#
# Environment:
#   VERCEL_TOKEN          a Vercel access token for the web project
#   VERCEL_TEAM_ID        the Vercel team that owns the project
#   VERCEL_PROJECT_ID     the web project
#   GITHUB_REPOSITORY_ID  this repository's numeric GitHub id (deploy only; set
#                         on Actions runners; locally:
#                         gh api repos/iangoodnight/delve-moar --jq .id)
#
# The release, staging, and preview workflows run it. Run by hand, a preview
# deploy is safe: previews sit behind Vercel's deployment protection. See
# docs/deploy.md.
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
       deploy_web.sh deploy [--production] <ref> <sha>
       deploy_web.sh alias <sha> <host>
       deploy_web.sh unalias <host>"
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

# Fails closed: a production build must not go live before its commit is known,
# and a preview must not go live at all. Staging asks for a preview of main,
# which is the branch Vercel builds production from.
confirm_build() {
  local id="$1" sha="$2" target="$3" deployment built
  deployment="$(api GET "/v13/deployments/${id}?teamId=${VERCEL_TEAM_ID}&withGitRepoInfo=true")" || {
    cancel "${id}"
    die "cannot read deployment ${id} to confirm its commit"
  }
  if [[ "${target}" == preview && "$(jq -r '.target // empty' <<<"${deployment}")" == production ]]; then
    cancel "${id}"
    die "Vercel builds deployment ${id} for production, not as a preview"
  fi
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

  confirm_build "${id}" "${sha}" "${target}"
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

# A host goes into a URL path, so only a plain DNS name is accepted.
require_host() {
  [[ "$1" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]] \
    || die "not a host name: $1"
}

# For a pull request, Vercel's GitHub integration starts its build on the same
# push that starts this job, so the deployment may not exist yet: wait until it
# does. Prints the newest preview of <sha>; another commit's build or a
# production one never counts.
find_preview() {
  local sha="$1" deadline=$((SECONDS + DEPLOY_WEB_TIMEOUT)) list id
  while :; do
    list="$(api GET "/v7/deployments?projectId=${VERCEL_PROJECT_ID}&teamId=${VERCEL_TEAM_ID}&sha=${sha}&limit=20")" \
      || die "cannot list the project's deployments"
    id="$(jq -r --arg sha "${sha}" \
      '[.deployments[]? | select((.gitSource.sha // .meta.githubCommitSha) == $sha and .target != "production")][0].uid // empty' \
      <<<"${list}")"
    if [[ -n "${id}" ]]; then
      printf '%s\n' "${id}"
      return 0
    fi
    ((SECONDS < deadline)) || die "Vercel has no preview of ${sha} after ${DEPLOY_WEB_TIMEOUT}s"
    sleep "${DEPLOY_WEB_INTERVAL}"
  done
}

assign_host() {
  [[ $# -eq 2 ]] || usage
  local sha="$1" host="$2"
  [[ "${sha}" =~ ^[0-9a-f]{40}$ ]] || die "not a full commit SHA: ${sha}"
  # a wildcard is fine here, where the host goes into a request's body
  require_host "${host#\*.}"
  require_env VERCEL_TOKEN VERCEL_TEAM_ID VERCEL_PROJECT_ID

  local id body
  id="$(find_preview "${sha}")"
  echo "deploy_web: the newest preview of ${sha:0:12} is deployment ${id}"
  wait_until_live "${id}" preview
  body="$(jq -n -c --arg alias "${host}" '{alias: $alias}')"
  api POST "/v2/deployments/${id}/aliases?teamId=${VERCEL_TEAM_ID}" "${body}" >/dev/null \
    || die "Vercel did not assign ${host} to deployment ${id}"
  echo "deploy_web: deployment ${id} is at https://${host}"
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
    echo "Web: preview of ${sha:0:12} at https://${host}" >>"${GITHUB_STEP_SUMMARY}"
  fi
}

# reply METHOD PATH: prints the HTTP status on the first line and the body
# after it, for the calls whose 404 is an answer rather than a failure (api()
# fails on every error status). Nothing is retried.
reply() {
  local method="$1" path="$2" output status=0
  output="$(curl --silent --show-error --write-out '\n%{http_code}' \
    --connect-timeout 10 --max-time 30 --request "${method}" \
    --header @<(printf 'Authorization: Bearer %s\n' "${VERCEL_TOKEN}") \
    "${VERCEL_API}${path}")" || status=$?
  ((status == 0)) || die "cannot reach Vercel for ${method} ${path%%\?*} (curl exit ${status})"
  printf '%s\n%s\n' "${output##*$'\n'}" "${output%$'\n'*}"
}

# Vercel deletes an alias by its id, not by its host, so the host is looked up
# first. A host that is not assigned (404) is the goal already reached, and a
# host another project holds is left alone.
remove_host() {
  [[ $# -eq 1 ]] || usage
  local host="$1"
  require_host "${host}"
  require_env VERCEL_TOKEN VERCEL_TEAM_ID VERCEL_PROJECT_ID

  local answer code body project uid
  answer="$(reply GET "/v4/aliases/${host}?teamId=${VERCEL_TEAM_ID}")"
  code="$(head -n 1 <<<"${answer}")"
  body="$(tail -n +2 <<<"${answer}")"
  case "${code}" in
    200) ;;
    404)
      echo "deploy_web: ${host} was not assigned"
      return 0
      ;;
    *) die "Vercel answered ${code} when asked about ${host}" ;;
  esac
  project="$(jq -r '.projectId // empty' <<<"${body}")"
  [[ "${project}" == "${VERCEL_PROJECT_ID}" ]] \
    || die "${host} belongs to ${project:-no project}, not ${VERCEL_PROJECT_ID}; left as it is"
  uid="$(jq -r '.uid // empty' <<<"${body}")"
  [[ "${uid}" =~ ^[A-Za-z0-9_-]+$ ]] || die "Vercel named no usable alias id for ${host}"

  answer="$(reply DELETE "/v2/aliases/${uid}?teamId=${VERCEL_TEAM_ID}")"
  code="$(head -n 1 <<<"${answer}")"
  case "${code}" in
    200) echo "deploy_web: removed ${host}" ;;
    404) echo "deploy_web: ${host} was already removed" ;;
    *) die "Vercel answered ${code} when asked to remove ${host}" ;;
  esac
}

main() {
  require_tools
  local cmd="${1:-}"
  shift || true
  case "${cmd}" in
    check) check "$@" ;;
    deploy) deploy "$@" ;;
    alias) assign_host "$@" ;;
    unalias) remove_host "$@" ;;
    *) usage ;;
  esac
}

main "$@"
