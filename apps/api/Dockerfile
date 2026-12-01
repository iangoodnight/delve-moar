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

# Every `uv run` (the CMD, the CD migration and seed steps, the compose dev
# command) runs on the venv synced above. The image has no uv.lock, so a
# syncing `uv run` would re-resolve from pyproject.toml at startup: newer,
# untested versions plus the dev group, downloaded on every new container.
ENV UV_NO_SYNC=1

# ---------------------------------------------------------------------------
# Application source
# ---------------------------------------------------------------------------
# pyproject.toml is read by config.py to seed the default version string.
# The VERSION env var (set by docker-compose) takes precedence at runtime.
COPY pyproject.toml ./
COPY app/ ./app/

# alembic.ini + alembic/ are required so the CD workflow can run
# `uv run alembic upgrade head` against production from this same image.
COPY alembic.ini ./
COPY alembic/ ./alembic/

# scripts/ ships in the image so the SRD seed (and other ops scripts) can run
# inside the deployed container via `fly ssh`, instead of from a local tunnel.
COPY scripts/ ./scripts/

# The vendored SRD snapshot the seed loads. The CD workflow runs the seed from
# this image after migrations, so content changes ship with the release.
COPY data/ ./data/

EXPOSE 8000

# In docker-compose dev mode the app/ directory is volume-mounted over this
# COPY, giving hot-reload without rebuilding the image.
CMD ["uv", "run", "uvicorn", "app.main:app", \
     "--host", "0.0.0.0", "--port", "8000"]
