# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Production image for the MCP server (Streamable HTTP transport).
#
# Built from the REPO ROOT (see apps/mcp/fly.toml build.context handling and
# the root .dockerignore), not apps/mcp: the server is a pnpm workspace member,
# so a --frozen-lockfile install needs the root lockfile, pnpm-workspace.yaml,
# and every workspace member's manifest.
#
# Single stage ships devDeps (typescript) alongside the runtime deps; the app
# is tiny, so a slimmer multi-stage prune is a later optimization, not a v1
# need. @delve-moar/api-types is a type-only import, erased at compile, so it is
# not a runtime dependency.
# ---------------------------------------------------------------------------
FROM node:26-bookworm-slim AS base

WORKDIR /repo

# pnpm via corepack, pinned by the root package.json "packageManager" field.
# Node 25+ no longer bundles corepack, so install it from npm first.
RUN npm install --global corepack@0.36.0 && corepack enable
ENV CI=1

# Manifests + lockfile only, so this layer rebuilds only when the lockfile
# changes. All workspace manifests are needed to satisfy --frozen-lockfile.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY apps/mcp/package.json apps/mcp/
COPY packages/api-types/package.json packages/api-types/
RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# Source, then compile TypeScript to apps/mcp/dist. apps/mcp/tsconfig.json
# extends the root tsconfig.base.json, so tsc needs it too.
COPY tsconfig.base.json ./
COPY packages/ packages/
COPY apps/mcp/ apps/mcp/
RUN pnpm --filter @delve-moar/mcp build

WORKDIR /repo/apps/mcp
ENV PORT=8080
EXPOSE 8080

CMD ["node", "dist/http.js"]
