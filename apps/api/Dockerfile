# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Base: official uv image with Python 3.12
# ---------------------------------------------------------------------------
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS base

WORKDIR /app

# Compile .pyc files at install time (faster container startup)
# copy mode: don't use hardlinks into the uv cache
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy

# ---------------------------------------------------------------------------
# Dependencies — separate layer so it only rebuilds when lockfile changes
# ---------------------------------------------------------------------------
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=uv.lock,target=uv.lock \
    --mount=type=bind,source=pyproject.toml,target=pyproject.toml \
    uv sync --frozen --no-dev --no-install-project

# Every `uv run` (the CMD, the release command's migration and seed steps, the
# compose dev command) runs on the venv synced above. The image has no
# uv.lock, so a syncing `uv run` would re-resolve from pyproject.toml at
# startup: newer, untested versions plus the dev group, downloaded on every new
# container.
ENV UV_NO_SYNC=1

# ---------------------------------------------------------------------------
# Application source
# ---------------------------------------------------------------------------
# pyproject.toml is read by config.py to seed the fallback version string.
# The VERSION env var (baked in below, or set by docker-compose) wins.
COPY pyproject.toml ./
COPY app/ ./app/

# alembic.ini + alembic/ are required so the release command can run
# `uv run alembic upgrade head` against production from this same image.
COPY alembic.ini ./
COPY alembic/ ./alembic/

# scripts/ ships in the image for the Fly release command (scripts/release.sh)
# and so the SRD seed (and other ops scripts) can run inside the deployed
# container via `fly ssh`, instead of from a local tunnel.
COPY scripts/ ./scripts/

# The vendored SRD snapshot the seed loads. The release command runs the seed
# from this image after migrations, so content changes ship with the release.
COPY data/ ./data/

# Release identity (#516). The deploy workflows and `task fly:deploy` pass the
# repo VERSION file and the commit SHA, so /health, the OpenAPI document, and
# the Sentry release name the running build. A build without them (compose,
# `task build:api`) leaves both empty, which config.py treats as unset. Declared
# last so a new SHA does not invalidate the cached layers above.
ARG VERSION=""
ARG GIT_SHA=""
ENV VERSION=${VERSION} \
    GIT_SHA=${GIT_SHA}

EXPOSE 8000

# In docker-compose dev mode the app/ directory is volume-mounted over this
# COPY, giving hot-reload without rebuilding the image.
CMD ["uv", "run", "uvicorn", "app.main:app", \
     "--host", "0.0.0.0", "--port", "8000"]
