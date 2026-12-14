#!/usr/bin/env bash
# Lint or format the staged files pre-commit hands us, for one TypeScript app.
#
# pre-commit runs from the repo root and passes repo-root-relative paths
# (apps/<app>/src/foo.ts). Each app keeps its own flat eslint + prettier config,
# so strip the app-dir prefix and run the tool from there for correct config +
# tsconfig resolution.
set -euo pipefail

app_dir="$1"
tool="$2"
shift 2

paths=()
for f in "$@"; do
  paths+=("${f#"${app_dir}/"}")
done

cd "${app_dir}"

case "${tool}" in
  eslint)
    exec pnpm exec eslint --fix --max-warnings 0 --no-warn-ignored "${paths[@]}"
    ;;
  prettier)
    exec pnpm exec prettier --write --ignore-unknown "${paths[@]}"
    ;;
  *)
    echo "precommit-ts.sh: unknown tool '${tool}'" >&2
    exit 1
    ;;
esac
