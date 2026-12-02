#!/usr/bin/env bats
#
# Unit tests for apps/api/scripts/release.sh, the Fly release command (#513).
#
# Hermetic: `uv` is stubbed onto PATH and logs its arguments, so nothing runs
# Alembic or touches a database. The script runs under plain `sh`, as Fly runs
# it, so a bashism would fail here too.

setup() {
  PROJECT_ROOT="$(cd "$(dirname "${BATS_TEST_FILENAME}")/.." && pwd)"
  SCRIPT="${PROJECT_ROOT}/apps/api/scripts/release.sh"

  STUB_BIN="${BATS_TEST_TMPDIR}/bin"
  mkdir -p "${STUB_BIN}"
  export UV_LOG="${BATS_TEST_TMPDIR}/uv.log"
  : >"${UV_LOG}"

  # every call is logged; UV_FAIL_ON makes the call whose args contain it fail
  cat >"${STUB_BIN}/uv" <<'STUB'
#!/usr/bin/env bash
echo "uv $*" >>"${UV_LOG}"
if [[ -n "${UV_FAIL_ON:-}" && "$*" == *"${UV_FAIL_ON}"* ]]; then
  exit 3
fi
exit 0
STUB

  chmod +x "${STUB_BIN}/uv"
  PATH="${STUB_BIN}:${PATH}"
}

@test "release runs the migrations, then the SRD load" {
  run sh "${SCRIPT}"
  [ "${status}" -eq 0 ]
  [ "$(wc -l <"${UV_LOG}" | tr -d ' ')" -eq 2 ]
  [ "$(sed -n 1p "${UV_LOG}")" = "uv run alembic upgrade head" ]
  [ "$(sed -n 2p "${UV_LOG}")" = "uv run python -m scripts.seed_srd all" ]
}

@test "release fails, and skips the SRD load, when a migration fails" {
  run env UV_FAIL_ON=alembic sh "${SCRIPT}"
  [ "${status}" -ne 0 ]
  [ "$(wc -l <"${UV_LOG}" | tr -d ' ')" -eq 1 ]
  [ "$(sed -n 1p "${UV_LOG}")" = "uv run alembic upgrade head" ]
}

@test "release fails when the SRD load fails" {
  run env UV_FAIL_ON=seed_srd sh "${SCRIPT}"
  [ "${status}" -ne 0 ]
  [[ "${output}" != *"release: done"* ]]
}
