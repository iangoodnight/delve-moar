#!/bin/sh
# Fly release command (#513), set as [deploy] release_command in fly.toml and
# fly.staging.toml. Fly runs it once per deploy, in a temporary machine on the
# new image in the app's primary region, before any app machine is updated. A
# non-zero exit stops the deploy, and the running version keeps serving.
#
# Both steps are idempotent, so a re-run deploy repeats them safely: Alembic
# skips applied revisions, and the SRD load leaves unchanged rows alone. The
# load runs after the migrations so it always sees the new schema.
#
# POSIX sh: the image's /bin/sh is dash, not bash.
set -eu

echo "release: applying migrations"
uv run alembic upgrade head

echo "release: loading the SRD snapshot"
uv run python -m scripts.seed_srd all

echo "release: done"
