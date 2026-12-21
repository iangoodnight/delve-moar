# Changelog

All notable changes to DelveMoar are recorded in this file.

The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) at the
per-app level. The top-level monorepo version (in
[`VERSION`](VERSION)) bumps at phase milestones; see
[ADR 0004](docs/decisions/0004-versioning-model.md).

For the per-PR convention and the manual release ritual, see the
[Changelog section in `CONTRIBUTING.md`](CONTRIBUTING.md#changelog).

## [Unreleased]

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

### Deprecated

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

### Security

## [0.1.6] - 2026-12-14

### Added

- API: a response to a request that uses a deprecated behavior now
  says so in its headers: `Deprecation` with the date the deprecation
  took effect, `Sunset` with the earliest date the behavior may stop,
  and a `Link` to the changelog entry (`rel="deprecation"`). The four
  running deprecations send them: a book PATCH sent as
  `application/json` (#475), a framework 404 or 405 with the `detail`
  field (#484), a book content link PUT that creates the link (#478),
  and a resend-verification that queues an email (#485). Responses
  that do not use a deprecated behavior are unchanged. (#524)

- Web: campaigns. A Campaigns page in your account lists the campaigns
  you run or play in, each marked DM or Player. Each campaign has its
  own page showing who runs it, the books it shares, and the players
  who have joined. As the DM, you can create a campaign, rename it,
  edit its description, delete it, and choose which of your books it
  shares; players see the same page without those controls. If the
  campaign changes while you edit it, for example in another tab,
  saving does not overwrite that change: the form says so, shows the
  latest version in the fields you left alone, and keeps your edits to
  save on top. (#176)

- Web: campaign invites. On a campaign's page, the DM invites a player
  by their username, sees the invites still waiting and can revoke
  them, and can remove a player. Invited players see their invites at
  the top of the Campaigns page, with a count on the Campaigns links
  in the account menus, and can accept or decline each one; accepting
  opens the campaign. A player can leave a campaign from its page.
  Revoking, declining, removing, and leaving each ask for confirmation
  first. (#543)

- Web: a back-to-top button. Once you are a couple of screens down any
  page, such as a long monster list or a big statblock, a round arrow
  button appears in the bottom-left corner. It takes you back to the
  top, without the smooth scroll if your device is set to reduce
  motion, and moves keyboard focus to the start of the page. (#550)

- API: `GET /v1/books?scope=shared` lists just the books shared with
  you through the campaigns you play in, leaving out your own books
  and the public ones. The default, `scope=all`, still lists every
  book you can read, shared ones included. (#249)

- Web: books shared with you. When a DM shares a book with a campaign
  you play in, it appears in My books under "Shared with you", with
  the name of the DM who shared it, and its name on the campaign's
  page is now a link to it. You can open it and read everything in it;
  only that DM can rename it, delete it, or change what is in it.
  (#249)

- API: every book now says how you relate to it, in a new `role`
  field: `owner` for a book you created and can change, `reader` for
  one you can only read, such as the SRD or a book shared with you
  through a campaign. (#249)

### Changed

- MCP server: the hosted server at `https://mcp.delvemoar.com/mcp` now
  keeps one machine running, so the first call after a quiet spell no
  longer waits several seconds for the server to start. (#521)

### Deprecated

### Removed

### Fixed

- Web: the confirmation before you delete your account now says that
  it also deletes the campaigns you run, so your players lose access
  to them, and takes you out of the campaigns you play in. It used to
  mention only your books. (#605)

- Web: on a campaign's page, the message under the invite field that a
  player already has an invite waiting, or already plays in the
  campaign, now clears once the DM revokes that invite or removes that
  player. It used to stay, contradicting the lists below it, until the
  DM edited the field. If the invite or player behind the message was
  missing from the page, the lists now show it. (#610)

- Web: on an iPhone, tapping into a text field, such as a page's
  search box, no longer zooms the page in and leaves it zoomed until
  you pinch out. On touch screens, text in fields is slightly larger
  (16px), the size below which Safari zooms in. (#549)

- API: `GET /health` now reports the release that is actually running.
  It answered `"version": "0.0.1"` on every deploy; it now gives the
  release version and a new `commit` field with the full commit SHA
  the build came from (`null` for local runs). Error reports carry the
  same release version. (#516)

- Web: links inside a sentence are now underlined, so they stand out
  from the words around them without relying on color alone: "Sign up"
  on the Log in page, "Log in" on the Sign up page and in the prompt
  to log in before saving something to a book, and "Create one in My
  books" on a campaign's page. (#612)

- Web: tables in spell and magic item descriptions, such as Animate
  Objects' statistics or a Bag of Tricks' roll table, now render as
  tables instead of lines of raw pipes and dashes. On a narrow screen,
  a wide table scrolls sideways. Headings in descriptions, such as the
  titles over Control Weather's tables, render as headings screen
  readers can navigate by, instead of bare text. (#529)

- Web: after you confirm removing a player or an entry from a book,
  revoking or declining an invite, or deleting a book, keyboard focus
  now moves to the same button on the next row, or the row before it
  if the removed row was last. Once the list is empty, focus moves to
  the heading or tab above it. Focus used to drop to the page itself,
  so keyboard and screen reader users had to find their place again.
  (#611)

- Web: after signing out, signing in as someone else in the same tab
  no longer shows the previous account's books for up to five minutes.
  Signing in, signing up, signing out, resetting a password, and
  deleting an account now clear everything the app had loaded for the
  previous account. (#176)

- Web: on an iPhone held sideways, scrolling to the end of the
  Monsters, Items, or Spells page now loads more results instead of
  stopping after the first twenty, including after turning the phone
  mid-scroll. (#544)

- API: a book shared with you through a campaign now names its owner
  in the `owner` field, as the API reference describes, in book lists,
  on the book itself, and in a campaign's book list. It used to be
  `null` unless the book was yours. To tell your own books from
  others', read the new `role` field rather than checking `owner` for
  `null`. (#249)

- Web: when the stylesheet for the site's fonts fails to load, for
  example on a dropped connection, the page now appears in the
  browser's fallback fonts instead of staying blank. And from the next
  update on, a tab left open across an update no longer stops at
  "Something went wrong." when it opens a page it had not loaded yet:
  it reloads that page once, onto the new version. (#606)

### Security

- API: error reports no longer include what a request sent. When a
  request failed with an unexpected server error, the report could
  include the request's contents, such as the current and new
  passwords in a password change or the email address in a signup.
  Reports now carry the error, where in the code it happened, and the
  request's method, address, and headers, but never its contents.
  (#574)

- API: error reports no longer include the values a failed database
  query was given. When a query failed unexpectedly, the report could
  quote them, such as the email address in a duplicate-key error.
  Reports now name the failure, the query, and the constraint
  involved, but never the values. (#588)

- API: error reports no longer include the addresses or contents of
  the emails the API sends. With the console mail transport, which
  staging uses, as does a self-hosted instance until it sets up SMTP,
  the report of a later error in the same request could carry the
  transport's log line: the recipient's address and a working
  verification, email-change, or password-reset link. The emails still
  appear in the server's own logs. With SMTP, when the mail server
  refused a recipient, the report quoted the address; it now names the
  failure and the server's reply code instead. (#587)

## [0.1.5] - 2026-12-01

### Added

- Dark mode (web): the app follows your system's light or dark setting
  and switches as soon as the setting changes, with no reload. A
  per-account appearance choice is planned. (#507)

- Editions (web): the monster, spell, and item lists have a 2014/2024
  toggle, and every entry carries an edition badge on cards, book
  pages, and detail pages. The toggle remembers your choice: on your
  account when signed in (also editable under Account > Preferences),
  or in this browser otherwise. Links keep the edition, so a shared
  `?edition=2024` link opens the same entries, and a book holding both
  editions links each entry to the right one. 2024 stat blocks show
  bonus actions, and 2024 weapons show their mastery. (#463)

- Account preferences (API): `/v1/account/preferences` is a resource
  of its own. `GET` reads it and `PATCH` updates it with a JSON Merge
  Patch (`application/merge-patch+json`, RFC 7396): members left out
  stay unchanged and `null` clears one; other patch formats get a 415
  with `Accept-Patch`. The first preference is `preferredEdition`, the
  SRD edition to browse by default. Preferences also come back as
  `preferences` on the account holder's own view (`/v1/auth/me`, the
  account export) and are never shown to other users. The edition
  preference does not change what the API serves to a request that
  names no edition. (#463)

- Campaign invites (API): `GET /v1/campaign-invites/{inviteId}` reads
  a pending invite back, for its invitee and for the campaign's owner.
  Anyone else, or an expired invite, gets a 404. (#472)

- API validators: every successful `GET` under `/v1` carries a strong
  `ETag`, and a request that sends it back in `If-None-Match` gets a
  `304 Not Modified` with no body when nothing changed, so clients and
  browsers can revalidate instead of downloading the same page again.
  Browser clients can read `ETag` and `Location` across origins.
  (#476)

- Conditional writes (API): `PATCH` and `DELETE` on `/v1/books/{id}`
  and `/v1/campaigns/{id}`, and `PATCH /v1/account/preferences`, honor
  `If-Match` and `If-None-Match`. Send the `ETag` you read in
  `If-Match` and the write goes ahead only if nothing changed since;
  if something did, it is a `412 Precondition Failed` and nothing
  changes, so two edits can no longer silently overwrite each other. A
  successful `PATCH` returns the new `ETag` and a `Content-Location`
  naming the resource. Preconditions are optional: requests without
  them work as before. (#477)

- Links (API): a single link can be checked without listing the
  collection. `GET /v1/books/{id}/monsters/{monsterId}` (and
  `/spells/{spellId}`, `/items/{itemId}`) answers 204 when the entry
  is in a book you can read and 404 otherwise, and
  `GET /v1/campaigns/{id}/books/{bookId}` does the same for a book
  enabled on a campaign you can read. (#478)

- Local stack: `task dev` now also runs the MCP server, at
  `http://localhost:8080/mcp` against the local API, and recompiles
  and restarts it on change. New tasks bring the stack up and down:
  `task up` (detached, returning once the services are ready),
  `task down` (keeps the database), `task logs`, and `task bootstrap`,
  which applies migrations and loads the SRD inside the api container,
  so a self-hosted stack needs only Docker and Task. `task dev:mcp`
  runs the MCP server on the host against `task dev:api`, and
  `MCP_PORT` and `POSTGRES_PORT` set the host ports. (#468)

- 2024 SRD (API, MCP, CLI): the catalog now includes the 2024 rules
  (SRD 5.2) alongside the 2014 rules (SRD 5.1). The monster, spell,
  and item endpoints take an optional `edition` (`2014` or `2024`,
  default `2014`, so existing requests are unchanged), and every entry
  carries an `edition` field so clients can label it. 2024 content is
  collected in a new "SRD 5.2" system book and loads on every deploy.
  The MCP tools take an `edition` argument and the CLI takes
  `--edition`. Monster content gains `bonus_actions` and weapon
  content gains `mastery`. See ADR 0016. (#463)

- SRD snapshot (API): the SRD catalog is now vendored in the repo as
  JSON and loaded offline, and every deploy loads it after migrations,
  so content changes ship with a release instead of needing a manual
  reseed. The deploy no longer depends on the upstream SRD API being
  up. `task srd:refresh` updates the snapshot for review. (#354)

- MCP server (`apps/mcp`): a read-only Model Context Protocol server
  over the public SRD catalog, so an assistant can look up monsters,
  spells, and items through tool calls
  (`search_monsters`/`get_monster` and the spell and item
  equivalents). It ships a stdio transport for local clients and a
  Streamable HTTP transport for the deployed endpoint, and is
  read-only and unauthenticated by design. (#462)

- Campaigns (API): create, list, update, and delete campaigns, and
  enable or disable the books a campaign shares with its members.
  Members gain read access to the content in a campaign's enabled
  books; writes are owner-only, and you can only share books you own.
  The web UI follows. (#176)

- Campaign membership (API): invite users to a campaign by their
  public handle, list and revoke pending invites, and view the member
  roster. Invitees list, accept, and decline their own invites, and
  any member can leave a campaign. Accepting is what creates
  membership and grants read access. Invites go by handle only (never
  email, so no address is disclosed), expire after a configurable
  window, and are revocable. The web UI follows. (#176)

- Privacy-friendly, env-toggleable web analytics (Plausible): off by
  default and inert until `VITE_APP_ANALYTICS_DOMAIN` is set, skipped
  when the visitor sends Do Not Track, and cookieless with no PII.
  Self-hosters point `VITE_APP_ANALYTICS_SRC` at their own instance,
  or leave it unset to disable. What is and is not collected is
  documented in [`docs/analytics.md`](docs/analytics.md). (#168)

- Hover-intent navigation prefetch: hovering or keyboard-focusing a
  primary nav link or a content card warms the destination's data
  before the click, so the next page renders without a loading flash.
  Prefetch is fire-and-forget, respects the query cache's freshness
  window, and fires at most once per hover. (#272)

### Changed

- Campaign invites (API): the invite routes name resources instead of
  actions. Accepting an invite is now
  `POST /v1/campaigns/{id}/members` with `{"inviteId": ...}`, which
  answers 201 with the new membership and its `Location`, and
  `GET /v1/campaigns/{id}/members/{handle}` reads a member back.
  Declining (by the invitee) and revoking (by the owner) are both
  `DELETE /v1/campaign-invites/{inviteId}`. The old `/accept`,
  `/decline`, and `DELETE /v1/campaigns/{id}/invites/{inviteId}`
  routes are gone; none had shipped in a release. (#479)

- Books and campaigns (API): `PATCH /v1/books/{id}` and
  `PATCH /v1/campaigns/{id}` take a JSON Merge Patch
  (`Content-Type: application/merge-patch+json`): a field left out is
  unchanged, `"description": null` clears the description, and
  `"name": null` is a 422 because a name cannot be removed. Campaign
  updates accept only merge patch and reject fields a campaign does
  not have with a 422. Any other content type is a 415 that names the
  accepted type in `Accept-Patch`. The web app now sends merge patch.
  (#475)

- Campaigns (API): `PUT /v1/campaigns/{id}/books/{bookId}` answers
  201, with `Location` naming the link, when it enables the book and
  204 when the book was already enabled, as HTTP requires of a PUT
  that creates its target. (#478)

- API errors: the errors the framework raises itself, a 404 for an
  unknown route and a 405 for a method a route does not support, now
  use the same `ErrorResponse` envelope as every other error
  (`status`, `developerMessage`, `userMessage`, `errorCode`,
  `moreInfo`), with `errorCode` `NOT_FOUND` or `METHOD_NOT_ALLOWED`.
  Their old `detail` field is still in the body. (#484)

### Deprecated

- Books (API): sending `Content-Type: application/json` to
  `PATCH /v1/books/{id}` is deprecated. Send the same body as
  `application/merge-patch+json` instead. Plain JSON keeps working for
  at least 90 days and one release; after that it will be a 415, and
  fields a book does not have will be a 422 instead of being ignored.
  (#475)

- API errors: the `detail` field on framework 404 and 405 errors is
  deprecated; read the `ErrorResponse` fields instead. It stays for at
  least 90 days and one release. (#484)

- Books (API): a `PUT /v1/books/{id}/monsters/{monsterId}` (or
  `/spells/{spellId}`, `/items/{itemId}`) that adds content to a book
  answers 204 today. After at least 90 days and one release it will
  answer 201, with `Location` naming the link, as HTTP requires of a
  PUT that creates its target. Adding content that is already in the
  book stays 204. Both statuses are documented now; accept either.
  (#478)

- Email verification (API): `POST /v1/auth/resend-verification`
  answers 204 today when it queues a verification email. After at
  least 90 days and one release it will answer 202 with a `message`,
  like `POST /v1/auth/password-reset`, since the email goes out after
  the response. An account that is already verified still gets 204.
  Both statuses are documented now; accept either. (#485)

### Removed

### Fixed

- API: every 401 response now carries the `WWW-Authenticate` challenge
  HTTP requires, saying where to sign in and which cookie holds the
  session:
  `Cookie realm="DelveMoar", form-action="/v1/auth/login", cookie-name=dm_session`.
  The header is documented on every 401 in the OpenAPI schema. Clients
  that ignore it see no change. (#473)

- API: every `201 Created` now says where the new resource lives.
  Creating a book, a campaign, an invite, or an account sends
  `Location` (and `Content-Location`, since the body is that resource)
  with the path to read it back: `/v1/books/{id}`,
  `/v1/campaigns/{id}`, `/v1/campaign-invites/{id}`, or `/v1/auth/me`.
  Response bodies are unchanged. (#472)

- API: every route that answers GET now answers HEAD, with the same
  status and headers and no body, as HTTP requires of every server; it
  used to be a 405. `OPTIONS` answers 204 with the methods a path
  supports, plus `Accept-Patch: application/merge-patch+json` where
  PATCH is allowed. A 405's `Allow` header now lists every method on
  the path: `PUT /v1/books/{id}` used to answer `Allow: GET`, leaving
  out PATCH and DELETE. CORS preflights are unchanged. (#474)

- Books (API): `PATCH /v1/books/{id}` with `{"name": null}` failed
  with a 500 from the database. It is now a 422, and the book is
  unchanged. (#475)

- The API image ran on dependency versions resolved at startup instead
  of the lockfile: the image has no `uv.lock`, so each `uv run` (the
  server, and the deploy's migration and seed steps) re-resolved from
  `pyproject.toml` and installed the newest allowed versions plus the
  dev tools, on every new container. It now runs on the locked
  environment it was built with, so production runs the versions CI
  tests and starts without a download. (#468)

- The web and MCP images failed to build: Node 26 no longer bundles
  corepack, so `task dev` could not start the web service, and the MCP
  image also left out the root `tsconfig.base.json` its build extends.
  Both images now install corepack before enabling it, and the MCP
  image copies the base config. (#468)

- The Ankheg's monster page failed to load (HTTP 500): its "AC 11
  while prone" armor-class entry names the condition as an SRD
  reference, which the API schema typed as a string. The schema now
  models it as a reference, and the stat block reads "11 (while
  prone)". Caught by the new offline check that every vendored SRD
  record builds a row the API can serve. (#354)

### Security

- API caching: responses under `/v1` now say how they may be cached.
  Responses depend on the session cookie, and caches do not protect
  cookies the way they protect `Authorization`, so a shared cache
  could have stored one user's response and served it to another. They
  now send `Cache-Control: private, no-cache` (`no-store` for
  `/v1/auth/*` and `/v1/account/*`) and `Vary: Cookie`. (#476)

- Tightened the API CORS policy now that requests carry credentials
  (session and CSRF cookies): the allowed methods and request headers
  are now the explicit set the API serves and the SPA sends
  (`Content-Type`, `X-CSRF-Token`) rather than `*`, and a `*` value
  for `CORS_ALLOWED_ORIGINS` is rejected at startup. Allowed origins
  stay configurable via `CORS_ALLOWED_ORIGINS` for self-hosting.
  (#360)

## [0.1.4] - 2026-08-09

### Added

- Account settings: signed-in users can now change their password and
  their email from the Account page. Changing the password
  re-authenticates with the current one, then signs out other devices
  while keeping the current session. Changing the email stages the new
  address and sends a confirmation link to it; the account's email
  switches over only once that link is confirmed, so a mistyped
  address can never capture the account. (#175)

### Changed

### Deprecated

### Removed

### Fixed

- The API no longer returns 500s from stale database connections. The
  async engine now enables `pool_pre_ping` (a liveness check that
  transparently reconnects a connection closed server-side, e.g. by
  the Fly proxy dropping an idle connection or a DB restart) plus a
  30-minute `pool_recycle` age cap. Both are tunable via
  `DB_POOL_PRE_PING` and `DB_POOL_RECYCLE_SECONDS`. (#303)
- Removing a monster, spell, or item from a book now asks for
  confirmation first, so a single mis-click no longer drops an entry
  from a collection. (#302)

### Security

## [0.1.3] - 2026-07-04

### Added

- Server-side authentication for the API (ADR 0010): email/password
  signup, login, and logout under `/v1/auth`, backed by argon2id
  password hashing and opaque server-side sessions in HttpOnly cookies
  (sliding expiry, revocable, with "sign out everywhere"). Requests
  are protected by a double-submit CSRF token, and a single
  `get_current_user` seam reads identity so OAuth can be added later
  without touching handlers. A `GET /v1/auth/me` endpoint returns the
  current user.
- IP-based rate limiting on the auth endpoints (ADR 0010 threat
  model): login and signup return `429 Too Many Requests` with a
  `Retry-After` header once a per-IP budget is exceeded. Limits are
  tunable per environment (`RATE_LIMIT_LOGIN`, `RATE_LIMIT_SIGNUP`)
  and the whole feature can be toggled off (`RATE_LIMIT_ENABLED`).
  Counters use in-process storage by default, swappable to Redis
  (`RATE_LIMIT_STORAGE_URI`) without a code change. The limiter is a
  reusable dependency, ready to apply to password-reset and content
  writes as those land.
- Public usernames as the account identity (refining the unreleased
  ADR 0010 auth core): signup now requires a `username` (lowercase
  letters, digits, hyphen, and underscore; 3-30 characters; unique),
  and login accepts either the username or the email in a single
  `identifier` field. A user's email is returned only in their own
  `GET /v1/auth/me` view and never to other users, keeping email out
  of the public author attribution that homebrew publishing will use.
- Email verification and password reset for accounts (ADR 0010):
  signup now emails a verification link, `POST /v1/auth/verify-email`
  confirms the address, and `POST /v1/auth/resend-verification` sends
  a fresh one. Forgotten passwords are recovered via
  `POST /v1/auth/password-reset`, which always returns the same
  acknowledgement so it never reveals whether an account exists, and
  `POST /v1/auth/password-reset/confirm`, which sets the new password
  and signs the account out of every active session. Mail goes through
  a configurable transport (`MAILER_TRANSPORT`): a console transport
  that logs the message for local development and CI, or SMTP for real
  delivery. Tokens are single-use and expiring; unverified accounts
  can still sign in.
- Web UI for the authentication flows (ADR 0010): signup, login, and
  logout screens, plus email-verification and password-reset pages
  that read their token from the link, all wired to the `/v1/auth` API
  through a credentialed client that attaches the double-submit CSRF
  token automatically. A session context derives sign-in state from
  the cached `GET /v1/auth/me` result, so the header reacts to signing
  in and out without a refresh: anonymous visitors get an account menu
  with log in / sign up, signed-in users get their account and a log
  out action. The `/account` route is guarded and returns visitors to
  where they were headed once they sign in. Server errors surface
  inline on the relevant field, or as a toast when they do not map to
  one.
- Books, owner-defined collections of content (ADR 0014). A book
  groups monsters, spells, and items, and the SRD catalog is now
  itself a system book. The `/v1/books` API lets a signed-in user
  create, list, rename, and delete their own books, browse the public
  SRD book, and curate content into a book (add or remove monsters,
  spells, and items; the same content can belong to many books).
  Listing a book's contents supports the same search and ordering as
  the catalog endpoints. Reads are scoped to the owner or public
  books; writes are owner-only and the SRD book is read-only. The
  browser UI follows in a later change.
- Book-aware browsing of the SRD catalog (ADR 0014, building on the
  `/v1/books` API). The monster, spell, and item list endpoints accept
  a repeatable `book` filter that narrows results to content in any of
  the given books (each must be one you can read, else 404), and an
  `include=book_memberships` option that annotates each entry with the
  signed-in user's own books containing it (omitted for anonymous
  requests). The `/v1/books` list accepts `scope=owned` to return only
  the books you created. These power the upcoming book management UI's
  filtering, "in your books" badges, and add-to-book controls.
- The monster, spell, and item summaries (and details) now include the
  content item's `id` (its UUID). The add-to-book and remove-from-book
  controls need this identifier because the membership endpoints key
  on the content id, not the slug.
- Account self-service for signed-in users (#280). A new `/v1/account`
  API can permanently delete the current account, which requires
  re-entering the current password and then cascades the account's
  sessions, email tokens, and owned books (the public SRD system book,
  which has no owner, is untouched) and signs the browser out.
  `GET /v1/account/export` returns a portable JSON copy of the account
  record and the books it owns, listing each book's content by id. The
  account page surfaces both as a data export and a confirmed,
  password- gated "delete account" action.

### Changed

- SRD descriptions in the spell, item, and monster detail views now
  render a limited markdown subset: bold and italic emphasis,
  blockquotes, links, inline code, and lists. Unsupported markdown
  (such as tables) and any raw HTML degrade safely to plain text.

### Deprecated

### Removed

### Fixed

- SRD description paragraphs in the spell, item, and monster detail
  views no longer use a hanging indent; body text now wraps to a
  readable line length instead.

### Security

- Bump `react-router` to 7.17.0 (via `react-router-dom`), clearing
  three advisories: a turbo-stream deserialization RCE
  (GHSA-49rj-9fvp-4h2h), a DoS via the `__manifest` endpoint
  (GHSA-8x6r-g9mw-2r78), and a protocol-relative open redirect
  (GHSA-2j2x-hqr9-3h42).
- Pin the transitive `ws` under the Kubb codegen tooling to
  `>= 8.20.1` via a `pnpm.overrides` entry, clearing an
  uninitialized-memory disclosure (GHSA-58qx-3vcg-4xpx).
- Pin the transitive `shell-quote` under the Kubb codegen tooling to
  `>= 1.8.4` via a `pnpm.overrides` entry, clearing a critical
  advisory in `quote()` (newlines not escaped in object `.op` values,
  GHSA-w7jw-789q-3m8p). The package is codegen-time only and never
  ships at runtime.
- Pin the transitive `esbuild` under the web build tooling to
  `^0.28.1` via a `pnpm.overrides` entry, clearing two advisories: a
  Deno binary-integrity remote code execution via
  `NPM_CONFIG_REGISTRY` (GHSA-gv7w-rqvm-qjhr) and an arbitrary file
  read in the dev server on Windows (GHSA-g7r4-m6w7-qqqr). The package
  is build-time only (Vite/Storybook/Vitest) and never ships at
  runtime.
- Pin three more transitive dependencies via `pnpm.overrides`,
  clearing their advisories: `form-data` to `^4.0.6` (CRLF injection
  via unescaped multipart field names, GHSA-hmw2-7cc7-3qxx; reachable
  at runtime through `axios`), `ws` to `^7.5.11` / `^8.21.0` (memory-
  exhaustion DoS, GHSA-96hv-2xvq-fx4p; build-time only, via Storybook
  and the Kubb codegen tooling), and `js-yaml` to `^4.2.0`
  (quadratic-complexity DoS in merge-key handling,
  GHSA-h67p-54hq-rp68; build-time only, via commitlint). The `ws` pin
  replaces the earlier Kubb-scoped override so both the Storybook and
  codegen paths are covered.

## [0.1.2] - 2026-05-18

The bugfix for the production deploy issues in v0.1.1 did not fully
resolve the problems with the API running on Fly.io. The site was live
but the API had crashed as a result of a missing alembic migration.
This patch mounts the alembic files into the production images.
Bundled with it is a small update to CONTRIBUTING.md capturing lessons
learned from the initial two releases.

## [0.1.1] - 2026-05-18

First working production deploy. v0.1.0 was tagged but never
successfully served traffic — several config and platform issues only
surfaced once the CD workflow tried to roll out the image on Fly.io.
This patch bundles the fixes so the deploy pipeline produces a live
site.

### Fixed

- infra: fly.toml `auto_stop_machines` updated from the deprecated
  string enum (`'stop'`) to the bool flyctl 0.4.x expects. (#137)
- infra: `task fly:deploy` now builds with `--platform linux/amd64` so
  M1 hosts produce an image Fly's amd64 runtime can run. (#137)
- api: `DATABASE_URL` injected by `fly postgres attach` is now coerced
  into the asyncpg dialect (`postgres://` → `postgresql+asyncpg://`)
  and the `sslmode` query parameter is renamed to asyncpg's `ssl`. The
  previous attempt to strip it left asyncpg to negotiate SSL by
  default, which fails on Fly's internal `.flycast` network. (#137,
  #138)
- api: `cors_allowed_origins` is now annotated with `NoDecode` so the
  CSV `BeforeValidator` receives the raw env value instead of
  pydantic-settings trying to JSON-decode it and crashing on startup.
  (#137)

## [0.1.0] - 2026-05-18

Phase 1a: SRD catalog, read-only. Anyone can browse the full 5e SRD
through the web app. The full stack (seed → API → codegen → web) is
proven on real content. The site is publicly hostable with noindex
while the product matures.

### Added

- infra: production deploy pipeline -- Vercel (web SPA) + Fly.io
  (API) + Fly Postgres, with Terraform IaC under
  `infra/terraform/fly/` and a CD workflow that builds the API image,
  runs migrations, and deploys on GitHub Release publish (#126)
- web,api: belt-and-suspenders noindex -- `robots.txt` (Disallow: /),
  `<meta name="robots" content="noindex, nofollow">` in `index.html`,
  and `X-Robots-Tag: noindex, nofollow` middleware on the API (#126)
- docs: `docs/deploy.md` deployment runbook covering release ritual,
  rollback steps, and first-time infrastructure provisioning (#126)
- web: `@axe-core/react` for development-time accessibility logging in
  the browser console (#106)
- web: `vitest-axe` with `toHaveNoViolations` assertions in unit
  tests; first assertion in `home-page.test.tsx` (#106)
- web: Monster list page at `/monsters` with search, type / CR
  filters, and infinite scroll. URL-driven filter state for
  deep-linkable views.
- web: Monster detail page at `/monsters/:slug` with the full SRD stat
  block (identity, combat, ability scores, traits, actions, special
  abilities, optional reactions and legendary actions), a
  content-source-driven attribution footer, a layout-mirroring loading
  skeleton, and 404 / generic error states.
- web: Spell list page at `/spells` with search, school / level
  filters, and infinite scroll. URL-driven filter state for
  deep-linkable views. (#48)
- web: Spell detail page at `/spells/:slug` rendering casting time,
  range, components (V/S/M with material parenthetical), duration
  (with concentration prefix when applicable), optional ritual flag
  and caster classes, multi-paragraph description, optional "At Higher
  Levels" section, attribution footer, layout-mirroring loading
  skeleton, and 404 / generic error states. (#48)
- web: Item list page at `/items` with search, category, and rarity
  filters, and infinite scroll. The rarity filter automatically clears
  (and disables) when a mundane-only category is picked, so the list
  does not silently render empty. (#49)
- web: Item detail page at `/items/:slug` rendering both mundane
  equipment (cost, weight, weapon / armor stats, properties) and magic
  items (rarity badge, attunement, description paragraphs). Properties
  block uses the same `figure` + responsive 3-column grid pattern as
  the monster combat block. Same attribution footer, loading skeleton,
  and 404 / generic error treatment as the spell page. (#49)
- web: DelveMoar branded favicon set replacing the Vite default.
  Theme-aware SVG (light / dark variants via `prefers-color-scheme`
  CSS embedded in the asset), maskable Android icons for PWA install,
  Apple touch icon, multi-size ICO + 96×96 PNG fallback, web app
  manifest with `DelveMoar` / `DM` identity, and
  `prefers-color-scheme`-aware `theme-color` meta tags. (#123)
- api: Pydantic content schemas for monster, spell, and item content
  payloads, replacing the previous untyped `dict[str, Any]` fields on
  the detail response models. All content fields are validated at the
  API boundary with strict types on declared fields and
  `extra='allow'` for forward-compatible passthrough of unmodeled SRD
  additions. (#124)
- api,web: OpenAPI → Zod codegen pipeline. Kubb (`@kubb/cli` +
  `@kubb/plugin-zod`) generates Zod schemas alongside the existing
  openapi-typescript TS types, output to
  `packages/api-types/src/zod/`. Available to FE consumers as
  `@delve-moar/api-types/zod`. (#124)

### Changed

- api: Detail endpoint JSON responses now use camelCase for all nested
  `content` and `contentSource` fields (e.g. `licenseUrl`,
  `weaponCategory`, `armorClass.dexBonus`, `castingTime`,
  `passivePerception`). Top-level response fields were already
  camelCase; this extends the convention through to the nested
  payload. **Breaking change** for any direct API consumer: snake_case
  key access (`license_url`, `weapon_category`, etc.) no longer works.
  (#124)
- web: FE no longer performs Zod boundary parsing on detail responses;
  the API contract is the single source of truth via OpenAPI codegen.
  The four `srd-{content-source,item,monster,spell}-content.schema.ts`
  files are removed; consumers import TS types from
  `@delve-moar/api-types` directly. (#124)

### Fixed

- web: Monster CR min / max filter inputs now clamp to a valid range;
  setting one bound past the other auto-bumps the other to match,
  rather than yielding an empty resultset with no explanation. (#48)
- web: Monster action paragraphs no longer carry the hanging indent
  below the `sm` breakpoint, recovering reading width on narrow
  viewports. (#48)
