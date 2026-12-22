#!/usr/bin/env bash
set -euo pipefail

# ---------------------------------------------------------------------------
# gen_types.sh — OpenAPI type generation pipeline
#
# Spins up this checkout's FastAPI server, fetches /openapi.json, and generates:
#   • TypeScript types  → packages/api-types/src/index.ts    (openapi-typescript)
#   • Zod schemas       → packages/api-types/src/zod/        (kubb)
#
# Prerequisites:
#   uv           python package manager  https://docs.astral.sh/uv/
#   pnpm         node package manager    https://pnpm.io/
#
# Run from repo root:
#   bash scripts/gen_types.sh
# ---------------------------------------------------------------------------

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

# A free port from the OS, not 8000: the Docker stack's API publishes 8000, and
# a server another checkout runs there would pass the health check and hand
# over its own document. 127.0.0.1, not localhost, so nothing on ::1 answers.
SERVER_PORT="$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()')"
SERVER_URL="http://127.0.0.1:${SERVER_PORT}"
API_PID=""

# Always stop the background server on exit, even if the script fails.
cleanup() {
  if [[ -n "${API_PID}" ]]; then
    echo "→ Stopping API server (PID ${API_PID})..."
    kill "${API_PID}" 2>/dev/null || true
    wait "${API_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT

# ── 1. Start the API server in the background ─────────────────────────────
echo "→ Starting API server on port ${SERVER_PORT}..."
(cd "${REPO_ROOT}/apps/api" && exec uv run --locked uvicorn app.main:app \
  --host 127.0.0.1 \
  --port "${SERVER_PORT}" \
  --log-level warning) &
API_PID=$!

# ── 2. Wait for the health endpoint to respond ────────────────────────────
echo "→ Waiting for API to become healthy..."
MAX_ATTEMPTS=30
attempt=0
until curl -sf "${SERVER_URL}/health" >/dev/null 2>&1; do
  if ! kill -0 "${API_PID}" 2>/dev/null; then
    API_PID=""
    echo "✗ The API server exited before it answered; its errors are above." >&2
    exit 1
  fi
  attempt=$((attempt + 1))
  if [[ ${attempt} -ge ${MAX_ATTEMPTS} ]]; then
    echo "✗ API did not start after ${MAX_ATTEMPTS}s — check apps/api for errors." >&2
    exit 1
  fi
  sleep 1
done
echo "✓ API is healthy."

# ── 3. Generate TypeScript types for apps/web ─────────────────────────────
# --immutable writes every property and array readonly, so the apps read an
# API body and copy it but never change it in place
echo "→ Generating TypeScript types → packages/api-types/src/index.ts"
pnpm dlx openapi-typescript "${SERVER_URL}/openapi.json" \
  --immutable \
  --output "${REPO_ROOT}/packages/api-types/src/index.ts"
echo "✓ TypeScript types generated."

# ── 3a. Generate Zod schemas via Kubb ─────────────────────────────────────
# Kubb config reads ${OPENAPI_URL} directly and writes Zod schemas under
# packages/api-types/src/zod/. See packages/api-types/kubb.config.ts.
echo "→ Generating Zod schemas → packages/api-types/src/zod/"
OPENAPI_URL="${SERVER_URL}/openapi.json" pnpm --filter @delvemoar/api-types gen:zod
echo "✓ Zod schemas generated."

# ── 3b. Normalize Kubb output ────────────────────────────────────────────
# The pre-commit 'end-of-file-fixer' and 'trailing-whitespace' hooks would
# fix a missing final newline or trailing whitespace on commit, but CI skips
# those hooks. Kubb writes clean files today; running the same normalization
# here keeps the drift check green if a release stops doing so.
echo "→ Normalizing Kubb Zod output..."
python3 - "${REPO_ROOT}/packages/api-types/src/zod" <<'PYEOF'
import pathlib, sys
for p in pathlib.Path(sys.argv[1]).rglob("*.ts"):
    text = p.read_text()
    normalized = "\n".join(line.rstrip(" \t") for line in text.splitlines()) + "\n"
    if normalized != text:
        p.write_text(normalized)
PYEOF
echo "✓ Kubb output normalized."

echo ""
echo "All done. Review then commit the generated files:"
echo "  packages/api-types/src/index.ts"
echo "  packages/api-types/src/zod/"
