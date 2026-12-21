#!/usr/bin/env bats
#
# Unit tests for scripts/deploy_web.sh, the web deploy of a release (#514) and
# of staging (#604), and the staging hosts it gives previews (#664).
#
# Hermetic: `curl` is stubbed onto PATH, so nothing reaches Vercel. The stub
# logs each call's arguments, keeps the headers and bodies handed to it, and
# answers from fixture files. Each read of a deployment answers the next line
# of the states file and repeats the last one, and each listing of deployments
# does the same with the lists file.

setup() {
  PROJECT_ROOT="$(cd "$(dirname "${BATS_TEST_FILENAME}")/.." && pwd)"
  SCRIPT="${PROJECT_ROOT}/scripts/deploy_web.sh"

  STUB_BIN="${BATS_TEST_TMPDIR}/bin"
  mkdir -p "${STUB_BIN}"
  export CURL_LOG="${BATS_TEST_TMPDIR}/curl.log"
  export CURL_HEADERS="${BATS_TEST_TMPDIR}/headers.log"
  export CURL_BODIES="${BATS_TEST_TMPDIR}/bodies.log"
  export CURL_STATES="${BATS_TEST_TMPDIR}/states"
  export CURL_PROJECT="${BATS_TEST_TMPDIR}/project.json"
  export CURL_CREATED="${BATS_TEST_TMPDIR}/created.json"
  export CURL_LISTS="${BATS_TEST_TMPDIR}/lists"
  export CURL_ALIAS="${BATS_TEST_TMPDIR}/alias.json"
  : >"${CURL_LOG}"
  : >"${CURL_HEADERS}"
  : >"${CURL_BODIES}"
  : >"${CURL_STATES}"
  : >"${CURL_LISTS}"
  echo '{"id":"prj_test","name":"delvemoar-web"}' >"${CURL_PROJECT}"
  echo '{"alias":"pr-7.staging.delvemoar.com","uid":"als_test","projectId":"prj_test","deploymentId":"dpl_pr"}' \
    >"${CURL_ALIAS}"
  echo '{"id":"dpl_1","url":"web-abc.vercel.app","inspectorUrl":"https://vercel.com/inspect/dpl_1","readyState":"QUEUED"}' \
    >"${CURL_CREATED}"

  # CURL_FAIL_ON, a glob over "METHOD /path", makes matching calls fail the way
  # `curl --fail-with-body` does on an HTTP error: the body, then exit 22.
  cat >"${STUB_BIN}/curl" <<'STUB'
#!/usr/bin/env bash
method=GET
args=("$@")
for ((i = 0; i < ${#args[@]}; i++)); do
  case "${args[i]}" in
    --request) method="${args[i + 1]}" ;;
    --header)
      if [[ "${args[i + 1]}" == @* ]]; then
        cat "${args[i + 1]#@}" >>"${CURL_HEADERS}"
      fi
      ;;
    --data) printf '%s\n' "${args[i + 1]}" >>"${CURL_BODIES}" ;;
  esac
done
url="${!#}"
# the next line of a queue file, or its last line once one is left
next_answer() {
  if [[ "$(wc -l <"$1")" -gt 1 ]]; then
    head -n 1 "$1"
    tail -n +2 "$1" >"$1.next"
    mv "$1.next" "$1"
  else
    cat "$1"
  fi
}
echo "${method} ${url} | $*" >>"${CURL_LOG}"
path="${url#https://api.vercel.com}"
path="${path%%\?*}"
# unquoted on purpose: CURL_FAIL_ON is a glob
if [[ -n "${CURL_FAIL_ON:-}" && "${method} ${path}" == ${CURL_FAIL_ON} ]]; then
  echo '{"error":{"code":"forbidden","message":"Not authorized"}}'
  exit 22
fi
case "${method} ${path}" in
  "GET /v9/projects/"*) cat "${CURL_PROJECT}" ;;
  "POST /v13/deployments") cat "${CURL_CREATED}" ;;
  "PATCH /v12/deployments/"*) echo '{}' ;;
  "GET /v13/deployments/"*) next_answer "${CURL_STATES}" ;;
  "GET /v7/deployments") next_answer "${CURL_LISTS}" ;;
  "POST /v2/deployments/"*"/aliases") echo '{"uid":"als_1","alias":"set"}' ;;
  # unalias reads the status after the body, through --write-out
  "GET /v4/aliases/"*)
    code="${CURL_ALIAS_CODE:-200}"
    if [[ "${code}" == 200 ]]; then
      cat "${CURL_ALIAS}"
    else
      echo '{"error":{"code":"not_found","message":"The alias was not found"}}'
    fi
    printf '\n%s' "${code}"
    ;;
  "DELETE /v2/aliases/"*)
    echo '{"status":"SUCCESS"}'
    printf '\n%s' "${CURL_DELETE_CODE:-200}"
    ;;
  *)
    echo "unexpected request: ${method} ${path}" >&2
    exit 2
    ;;
esac
STUB
  chmod +x "${STUB_BIN}/curl"
  PATH="${STUB_BIN}:${PATH}"

  export VERCEL_TOKEN=test-token-value
  export VERCEL_TEAM_ID=team_test
  export VERCEL_PROJECT_ID=prj_test
  export GITHUB_REPOSITORY_ID=123456
  export GITHUB_STEP_SUMMARY="${BATS_TEST_TMPDIR}/summary.md"
  export DEPLOY_WEB_INTERVAL=0
  export DEPLOY_WEB_TIMEOUT=60
  export DEPLOY_WEB_PROMOTE_GRACE=60
  SHA=0123456789abcdef0123456789abcdef01234567
}

# answer JSON: queues one answer to a read of the deployment, building the tag's
# commit unless JSON says otherwise
answer() {
  jq -nc --arg sha "${SHA}" --argjson extra "$1" \
    '{id: "dpl_1", url: "web-abc.vercel.app", gitSource: {sha: $sha}} + $extra' \
    >>"${CURL_STATES}"
}

# ── check ────────────────────────────────────────────────────────────────────

@test "check names the project and keeps the token out of curl's arguments" {
  run bash "${SCRIPT}" check
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"can read the Vercel project delvemoar-web"* ]]
  grep -q "^GET https://api.vercel.com/v9/projects/prj_test?teamId=team_test " "${CURL_LOG}"
  grep -qx "Authorization: Bearer test-token-value" "${CURL_HEADERS}"
  [ "$(grep -c test-token-value "${CURL_LOG}")" -eq 0 ]
}

@test "check fails with Vercel's message when the token is refused" {
  run env CURL_FAIL_ON="GET /v9/projects/*" bash "${SCRIPT}" check
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"Not authorized"* ]]
  [[ "${output}" == *"cannot read the Vercel project"* ]]
}

@test "a missing variable stops the script before any request" {
  run env -u VERCEL_TOKEN bash "${SCRIPT}" check
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"VERCEL_TOKEN is unset"* ]]
  [ ! -s "${CURL_LOG}" ]
}

@test "an id that does not belong in a URL is refused" {
  run env VERCEL_PROJECT_ID="prj_test?x=1" bash "${SCRIPT}" check
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"VERCEL_PROJECT_ID has unexpected characters"* ]]
  [ ! -s "${CURL_LOG}" ]
}

# ── deploy: the request ──────────────────────────────────────────────────────

@test "deploy refuses anything but a full commit SHA" {
  run bash "${SCRIPT}" deploy --production v0.1.7 0123456
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"not a full commit SHA"* ]]
  [ ! -s "${CURL_LOG}" ]
}

@test "deploy --production asks for a production build of the tag's commit" {
  answer '{"readyState":"READY","readySubstate":"PROMOTED","target":"production"}'
  run bash "${SCRIPT}" deploy --production v0.1.7 "${SHA}"
  [ "${status}" -eq 0 ]

  local body
  body="$(head -n 1 "${CURL_BODIES}")"
  [ "$(jq -r .target <<<"${body}")" = production ]
  [ "$(jq -r .name <<<"${body}")" = delvemoar-web ]
  [ "$(jq -r .project <<<"${body}")" = prj_test ]
  [ "$(jq -c .gitSource <<<"${body}")" \
    = "{\"type\":\"github\",\"repoId\":\"123456\",\"ref\":\"v0.1.7\",\"sha\":\"${SHA}\"}" ]
  grep -q "^POST https://api.vercel.com/v13/deployments?teamId=team_test&forceNew=1&skipAutoDetectionConfirmation=1 " \
    "${CURL_LOG}"

  # reads are retried, the create is not: a retry could start a second build
  [ "$(grep '^POST ' "${CURL_LOG}" | grep -c -- '--retry')" -eq 0 ]
  [ "$(grep '^GET ' "${CURL_LOG}" | grep -c -- '--retry 3')" -gt 0 ]

  [[ "${output}" == *"deployment dpl_1 serves production"* ]]
  grep -q "Web: production deployment \`dpl_1\` of \`v0.1.7\`" "${GITHUB_STEP_SUMMARY}"
}

@test "a preview deploy sends no target and finishes at READY" {
  answer '{"readyState":"BUILDING"}'
  answer '{"readyState":"READY"}'
  run bash "${SCRIPT}" deploy dev "${SHA}"
  [ "${status}" -eq 0 ]
  [ "$(head -n 1 "${CURL_BODIES}" | jq -r 'has("target")')" = false ]
  [[ "${output}" == *"is ready at https://web-abc.vercel.app"* ]]
}

@test "a preview that Vercel builds for production is cancelled" {
  answer '{"readyState":"QUEUED","target":"production"}'
  run bash "${SCRIPT}" deploy main "${SHA}"
  [ "${status}" -ne 0 ]
  grep -q "^PATCH https://api.vercel.com/v12/deployments/dpl_1/cancel?teamId=team_test " "${CURL_LOG}"
  grep -q "cancelled deployment dpl_1" <<<"${output}"
  grep -q "Vercel builds deployment dpl_1 for production, not as a preview" <<<"${output}"
}

@test "creation errors carry Vercel's message" {
  run env CURL_FAIL_ON="POST /v13/deployments" bash "${SCRIPT}" deploy --production v0.1.7 "${SHA}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"Not authorized"* ]]
  [[ "${output}" == *"did not create the deployment"* ]]
}

# ── deploy: the commit ───────────────────────────────────────────────────────

@test "a build of another commit is cancelled before it can go live" {
  answer '{"readyState":"QUEUED","gitSource":{"sha":"ffffffffffffffffffffffffffffffffffffffff"}}'
  run bash "${SCRIPT}" deploy --production v0.1.7 "${SHA}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"builds ffffffffffffffffffffffffffffffffffffffff, not ${SHA}"* ]]
  [[ "${output}" == *"cancelled deployment dpl_1"* ]]
  grep -q "^PATCH https://api.vercel.com/v12/deployments/dpl_1/cancel?teamId=team_test " "${CURL_LOG}"
}

@test "a build whose commit cannot be confirmed is cancelled" {
  answer '{"readyState":"QUEUED","gitSource":null}'
  run bash "${SCRIPT}" deploy --production v0.1.7 "${SHA}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"cannot confirm which commit"* ]]
  grep -q "^PATCH " "${CURL_LOG}"
}

@test "the commit may come from the deployment's Git metadata" {
  answer "{\"readyState\":\"READY\",\"readySubstate\":\"PROMOTED\",\"gitSource\":null,\"meta\":{\"githubCommitSha\":\"${SHA}\"}}"
  run bash "${SCRIPT}" deploy --production v0.1.7 "${SHA}"
  [ "${status}" -eq 0 ]
  [ "$(grep -c '^PATCH ' "${CURL_LOG}")" -eq 0 ]
}

# ── deploy: waiting ──────────────────────────────────────────────────────────

@test "a production deploy waits until the site serves the build" {
  answer '{"readyState":"QUEUED"}'
  answer '{"readyState":"BUILDING"}'
  answer '{"readyState":"READY","readySubstate":"STAGED"}'
  answer '{"readyState":"READY","readySubstate":"PROMOTED"}'
  run bash "${SCRIPT}" deploy --production v0.1.7 "${SHA}"
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"deploy_web: BUILDING"* ]]
  [[ "${output}" == *"deploy_web: READY (STAGED)"* ]]
  [[ "${output}" == *"deploy_web: READY (PROMOTED)"* ]]
}

@test "without a substate, assigned domains count as serving" {
  answer '{"readyState":"READY","aliasAssigned":true}'
  run bash "${SCRIPT}" deploy --production v0.1.7 "${SHA}"
  [ "${status}" -eq 0 ]
}

@test "a failed build fails the deploy with Vercel's reason" {
  answer '{"readyState":"BUILDING"}'
  answer '{"readyState":"ERROR","errorMessage":"Command \"pnpm build\" exited with 1"}'
  run bash "${SCRIPT}" deploy --production v0.1.7 "${SHA}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"ended ERROR: Command \"pnpm build\" exited with 1"* ]]
}

@test "a domain error fails the deploy at once" {
  answer '{"readyState":"READY","aliasError":{"code":"not_verified","message":"domain not verified"}}'
  run bash "${SCRIPT}" deploy --production v0.1.7 "${SHA}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"domains were not assigned: domain not verified"* ]]
}

@test "a ready build that never serves production fails after the grace period" {
  answer '{"readyState":"READY","readySubstate":"STAGED"}'
  run env DEPLOY_WEB_PROMOTE_GRACE=0 bash "${SCRIPT}" deploy --production v0.1.7 "${SHA}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"not serving production (STAGED)"* ]]
}

@test "a build that never finishes times out" {
  answer '{"readyState":"BUILDING"}'
  run env DEPLOY_WEB_TIMEOUT=0 bash "${SCRIPT}" deploy --production v0.1.7 "${SHA}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"still BUILDING after 0s"* ]]
}

# ── alias / unalias ──────────────────────────────────────────────────────────

HOST=pr-7.staging.delvemoar.com

# listing JSON: queues one answer to a listing of the project's deployments
listing() {
  printf '%s\n' "$1" >>"${CURL_LISTS}"
}

# the preview of the commit, as a listing names it
preview_of_commit() {
  jq -nc --arg sha "${SHA}" '{deployments: [{uid: "dpl_pr", gitSource: {sha: $sha}, target: null}]}'
}

@test "alias gives Vercel's preview of the commit its host" {
  listing "$(preview_of_commit)"
  answer '{"readyState": "READY"}'

  run bash "${SCRIPT}" alias "${SHA}" "${HOST}"
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"the newest preview of 0123456789ab is deployment dpl_pr"* ]]
  [[ "${output}" == *"deployment dpl_pr is at https://${HOST}"* ]]
  grep -q "^GET https://api.vercel.com/v7/deployments?projectId=prj_test&teamId=team_test&sha=${SHA}&limit=20 " "${CURL_LOG}"
  grep -q "^POST https://api.vercel.com/v2/deployments/dpl_pr/aliases?teamId=team_test " "${CURL_LOG}"
  grep -qx "{\"alias\":\"${HOST}\"}" "${CURL_BODIES}"
  grep -qx "Authorization: Bearer test-token-value" "${CURL_HEADERS}"
  [ "$(grep -c test-token-value "${CURL_LOG}")" -eq 0 ]
  grep -q "https://${HOST}" "${GITHUB_STEP_SUMMARY}"
}

@test "alias takes a wildcard host" {
  listing "$(preview_of_commit)"
  answer '{"readyState": "READY"}'

  run bash "${SCRIPT}" alias "${SHA}" "*.staging.delvemoar.com"
  [ "${status}" -eq 0 ]
  grep -qx '{"alias":"\*.staging.delvemoar.com"}' "${CURL_BODIES}"
}

@test "alias waits for Vercel to start and finish the build" {
  listing '{"deployments": []}'
  listing "$(preview_of_commit)"
  answer '{"readyState": "BUILDING"}'
  answer '{"readyState": "READY"}'

  run bash "${SCRIPT}" alias "${SHA}" "${HOST}"
  [ "${status}" -eq 0 ]
  [ "$(grep -c "^GET https://api.vercel.com/v7/deployments" "${CURL_LOG}")" -eq 2 ]
  [[ "${output}" == *"BUILDING"* ]]
  [ "$(grep -c "/aliases" "${CURL_LOG}")" -eq 1 ]
}

@test "alias takes neither another commit's build nor a production one" {
  listing "$(jq -nc --arg sha "${SHA}" '{deployments: [
    {uid: "dpl_other", gitSource: {sha: "ffffffffffffffffffffffffffffffffffffffff"}},
    {uid: "dpl_prod", gitSource: {sha: $sha}, target: "production"}]}')"

  run env DEPLOY_WEB_TIMEOUT=0 bash "${SCRIPT}" alias "${SHA}" "${HOST}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"Vercel has no preview of ${SHA} after 0s"* ]]
  [ "$(grep -c "/aliases" "${CURL_LOG}")" -eq 0 ]
}

@test "alias finds the commit in Vercel's Git metadata too" {
  listing "$(jq -nc --arg sha "${SHA}" '{deployments: [{uid: "dpl_meta", meta: {githubCommitSha: $sha}}]}')"
  answer '{"readyState": "READY"}'

  run bash "${SCRIPT}" alias "${SHA}" "${HOST}"
  [ "${status}" -eq 0 ]
  grep -q "^POST https://api.vercel.com/v2/deployments/dpl_meta/aliases" "${CURL_LOG}"
}

@test "alias assigns nothing when the preview's build fails" {
  listing "$(preview_of_commit)"
  answer '{"readyState": "ERROR", "errorMessage": "Build failed"}'

  run bash "${SCRIPT}" alias "${SHA}" "${HOST}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"ended ERROR: Build failed"* ]]
  [ "$(grep -c "/aliases" "${CURL_LOG}")" -eq 0 ]
}

@test "alias carries Vercel's message when the host is refused" {
  listing "$(preview_of_commit)"
  answer '{"readyState": "READY"}'

  run env CURL_FAIL_ON="POST /v2/deployments/*/aliases" bash "${SCRIPT}" alias "${SHA}" "${HOST}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"Not authorized"* ]]
  [[ "${output}" == *"Vercel did not assign ${HOST} to deployment dpl_pr"* ]]
}

@test "alias and unalias refuse a bad SHA or host before any request" {
  run bash "${SCRIPT}" alias 0123456 "${HOST}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"not a full commit SHA"* ]]
  run bash "${SCRIPT}" alias "${SHA}" "${HOST}/../v9/projects"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"not a host name"* ]]
  run bash "${SCRIPT}" alias "${SHA}" "pr.*.delvemoar.com"
  [ "${status}" -ne 0 ]
  grep -q "not a host name" <<<"${output}"
  run bash "${SCRIPT}" unalias "PR-7.staging.delvemoar.com?teamId=x"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"not a host name"* ]]
  # unalias puts the host in a URL, so it takes no wildcard
  run bash "${SCRIPT}" unalias "*.staging.delvemoar.com"
  [ "${status}" -ne 0 ]
  grep -q "not a host name" <<<"${output}"
  [ ! -s "${CURL_LOG}" ]
}

@test "unalias looks the host up and removes it by its alias id" {
  run bash "${SCRIPT}" unalias "${HOST}"
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"removed ${HOST}"* ]]
  grep -q "^GET https://api.vercel.com/v4/aliases/${HOST}?teamId=team_test " "${CURL_LOG}"
  grep -q "^DELETE https://api.vercel.com/v2/aliases/als_test?teamId=team_test " "${CURL_LOG}"
  grep -qx "Authorization: Bearer test-token-value" "${CURL_HEADERS}"
  [ "$(grep -c test-token-value "${CURL_LOG}")" -eq 0 ]
}

@test "unalias counts a host that is not assigned as done" {
  run env CURL_ALIAS_CODE=404 bash "${SCRIPT}" unalias "${HOST}"
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"${HOST} was not assigned"* ]]
  [ "$(grep -c "^DELETE" "${CURL_LOG}")" -eq 0 ]
}

@test "unalias leaves a host that another project holds" {
  jq -c '.projectId = "prj_other"' "${CURL_ALIAS}" >"${CURL_ALIAS}.next"
  mv "${CURL_ALIAS}.next" "${CURL_ALIAS}"

  run bash "${SCRIPT}" unalias "${HOST}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"${HOST} belongs to prj_other, not prj_test; left as it is"* ]]
  [ "$(grep -c "^DELETE" "${CURL_LOG}")" -eq 0 ]
}

@test "unalias counts a host removed in the meantime as done" {
  run env CURL_DELETE_CODE=404 bash "${SCRIPT}" unalias "${HOST}"
  [ "${status}" -eq 0 ]
  [[ "${output}" == *"${HOST} was already removed"* ]]
}

@test "unalias fails on any other answer" {
  run env CURL_ALIAS_CODE=403 bash "${SCRIPT}" unalias "${HOST}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"Vercel answered 403 when asked about ${HOST}"* ]]
  [ "$(grep -c "^DELETE" "${CURL_LOG}")" -eq 0 ]

  run env CURL_DELETE_CODE=403 bash "${SCRIPT}" unalias "${HOST}"
  [ "${status}" -ne 0 ]
  [[ "${output}" == *"Vercel answered 403 when asked to remove ${HOST}"* ]]
}
