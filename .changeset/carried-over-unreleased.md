---
"delvemoar": patch
---

### Added

- API: the account export (`GET /v1/account/export`) now includes the
  campaigns the account runs, with their shared books, members, and
  invites; the campaigns it plays in; and the invites waiting for it.
  Other users appear only by their public handle, never by email or
  id. The new fields, `campaigns`, `campaignMemberships`, and
  `campaignInvites`, are additive. (#590)
- API: `CORS_ALLOWED_ORIGIN_REGEX` lets a deployment trust the origins
  that match a pattern, alongside the exact origins in
  `CORS_ALLOWED_ORIGINS`. The pattern must match a whole `https`
  origin (`^https://...$`), and one that also matches an unrelated
  origin is rejected at startup. Staging uses it for pull request
  previews. (#664)

### Changed

- API: `/openapi.json` is now an OpenAPI 3.1 document, as FastAPI
  builds it, instead of a copy converted to OpenAPI 3.0.3. It
  describes the same endpoints, fields, and responses. A nullable
  field is written as an `anyOf` with `{"type": "null"}` instead of
  `nullable: true`, so code generators now see that nine object fields
  can be `null`, such as a book's `owner`, which is `null` for a
  system book: OpenAPI 3.0 tools ignored `nullable` next to a
  reference. A tool that reads only OpenAPI 3.0 needs a version that
  reads 3.1. (#585)

### Removed

- CLI: the `dm` command-line client (`apps/cli`) is no longer part of
  DelveMoar. It never had an installable release, and the web app and
  the MCP server already cover reading DelveMoar in a browser and from
  an AI assistant. A command-line client may come back after `/v1`
  reaches 1.0, as a client of the stable API. Its last version is in
  commit
  [`3158e33`](https://github.com/iangoodnight/delve-moar/tree/3158e33de8a6f975c4df9fc055cd421bd9de87d3/apps/cli),
  the same as in v0.1.6, so `git checkout 3158e33 -- apps/cli`
  restores it. (#621)

### Fixed

- Web: below 1024px wide, where the logo at the top of every page
  shrinks to "DM", screen readers now read its link as "DelveMoar
  Home". They used to read "D elve M oar Home". (#647)
