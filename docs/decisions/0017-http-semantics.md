# 0017. HTTP semantics: RFC 9110 as written, White House standards where it is silent

- Status: accepted
- Date: 2026-11-30

## Context

The `/v1` API is a public contract (ADR
[0001](0001-openapi-as-source-of-truth.md),
[API stability](../api-stability.md)), consumed by the web app, the
CLI, the MCP server, and integrators we will never meet. Its status
codes, methods, and headers are part of that contract as much as its
JSON fields are. Generic HTTP clients, proxies, caches, and libraries
already know what a 201 or a 405 means, so following the standard
gives integrators that knowledge for free; departing from it means
documenting and supporting each departure.

The team holds every route to RFC 9110 (HTTP Semantics), RFC 9111
(Caching), RFC 5789 (PATCH), and RFC 7396 (JSON Merge Patch), but none
of it was written down, and an audit of `/v1` on 2026-11-30 found it
was not followed consistently: 201s with no `Location`, 401s with no
`WWW-Authenticate`, no HEAD support, incomplete `Allow` headers, PATCH
routes taking plain JSON (and a 500 on `{"name": null}`),
non-idempotent PUTs, a DELETE with a body, and no validators or
caching headers anywhere
([#472](https://github.com/iangoodnight/delve-moar/issues/472) through
[#485](https://github.com/iangoodnight/delve-moar/issues/485)).

The RFCs settle most questions, but leave some choices to the server.
Ours are shaped by how the API authenticates: a server-side session in
a cookie, with a double-submit CSRF header (ADR
[0010](0010-authentication.md)). No registered HTTP authentication
scheme describes that, and caches give cookies none of the protection
they give `Authorization`.

The RFCs also say almost nothing about naming URLs or shaping response
bodies, which is where API styles differ most. The API already borrows
two pieces from the
[White House Web API Standards](https://github.com/WhiteHouse/api-standards):
the `ErrorResponse` envelope is their error format field for field,
and the paginated list envelope is their record limits format. Those
standards were archived in 2019 and will not change, so following them
means interpreting them where they do not fit.

## Decision

We will treat RFC 9110, RFC 9111, RFC 5789, and RFC 7396 as normative
for every route under `/v1`, and write the rules we rely on into
[`docs/conventions/http-api.md`](../conventions/http-api.md), which
reviewers hold API changes to. A deviation from it is a bug with an
issue. Fixing one on a shipped route follows the deprecation process
like any other breaking change.

Where the RFCs are silent, mostly on URL design and response bodies,
the White House Web API Standards are the fallback. An RFC always
outranks them. Their own HTTP verbs section defers to the HTTP
specification, so the two rarely compete.

Where the RFCs leave a choice, we choose:

- **PATCH is JSON Merge Patch only.** PATCH routes accept
  `application/merge-patch+json`, advertise it in `Accept-Patch`, and
  answer 415 to anything else. `null` clears a nullable field; `null`
  on a required field, or a member the resource does not have, is
  a 422.
- **The 401 challenge names the session cookie.** Every 401 carries
  `WWW-Authenticate: Cookie realm="DelveMoar", form-action="/v1/auth/login", cookie-name=dm_session`.
  The `Cookie` scheme and its parameters come from an expired IETF
  draft for cookie-based authentication
  (draft-broyer-http-cookie-auth-00). The scheme is not in the IANA
  registry (RFC 9110 section 16.4.1), but it meets the constraints
  section 16.4.2 puts on new schemes: every request carries what is
  needed to authenticate it, `realm` names a protection space, and
  parameters use the auth-param syntax. It tells a client where to
  sign in and which cookie carries the session, and browsers do not
  show a native login prompt for it. `cookie-name` follows the
  configured session cookie name.
- **Strong ETags from representation bytes.** Middleware hashes the
  body of every 200 GET under `/v1` into a strong `ETag` and answers
  `If-None-Match` with 304. Writes evaluate `If-Match` and
  `If-None-Match` against the same hash of the current representation.
  We send no `Last-Modified`.
- **Private by default.** `/v1` responses are
  `Cache-Control: private, no-cache` with `Vary: Cookie`, and
  `/v1/auth/*` and `/v1/account/*` are `no-store`. A route becomes
  shared-cacheable only once its response no longer depends on the
  session.
- **URLs are nouns, collections are plural, and paths stay shallow**,
  from the White House standards, with three calls of our own:
  - `/v1/account` and `/v1/auth` stay singular. They are singletons
    for the caller and never return a collection.
  - The auth routes that shipped through v0.1.4 (`login`, `logout`,
    `signup`, `verify-email`, and the rest) are actions, and keep
    their verb names. New routes, under `/auth` included, are nouns.
  - A link between two resources may nest one level deeper than
    resource/identifier/resource, because it has no identifier of its
    own. Anything that has one gets a top-level URI.
- **Non-idempotent work is a POST named by a noun.** Requests that
  send mail, issue or consume tokens, rotate sessions, or
  re-authenticate are POSTs, named for what they create or start
  (`/v1/auth/password-reset`, `/v1/auth/email-change`). DELETE carries
  no content, so a deletion that needs a password proves it in a
  separate step, not in the DELETE body.
- **Links are empty resources.** A link between two resources is
  created by a content-less PUT (201 new, 204 existing), read by GET
  (204 or 404), and removed by DELETE.
- **Errors keep the `ErrorResponse` envelope** as `application/json`,
  for every error under `/v1`, including the framework's own 404
  and 405.
- **We do not adopt** the standards' format suffixes (`.json`), JSONP,
  `mock` parameter, or their rule that a PUT to a missing element is
  an error. The conventions doc gives the reason for each.

## Considered alternatives

- **Keep "REST-ish" conventions and fix bugs as they come.** This is
  where we were, and it is how the audit's findings accumulated: each
  route made its own reasonable-looking choice. Without a written
  rule, review had nothing to point at. We wanted the rule to come
  from a standard clients already implement rather than from local
  taste.
- **No fallback, or a newer style guide as the fallback.** Without
  one, URL and body design falls back to taste again, which is the
  problem this ADR exists to fix. Newer guides exist and are more
  thorough, but the API already follows the White House standards for
  its errors and pagination, so adopting them formally changes nothing
  that has shipped. Their being archived is a cost we accept: they are
  short, stable, and easy to hold a review to.
- **Plural only, with `/v1/accounts/me`.** The standards allow no
  singular nouns, so the caller's account would become
  `/v1/accounts/me`. That moves every shipped account route for a
  name, when `/v1/account` never returns a collection and a plural
  would suggest it does.
- **Rename the shipped auth routes to nouns** (`POST /v1/sessions` for
  login, `DELETE /v1/sessions/current` for logout, `POST /v1/accounts`
  for signup). That is consistent, but it moves every sign-in flow
  through a deprecation window for little gain: sign-in is a set of
  actions, not a set of resources, and the names clients already use
  describe them well.
- **JSON Patch (RFC 6902) for PATCH.** JSON Patch can express
  operations merge patch cannot (array edits, explicit `test`
  operations, setting a field to `null` rather than removing it). Our
  resources are flat objects whose fields are either set or cleared,
  which is exactly what merge patch expresses, and a merge patch
  document looks like the resource it changes, so clients build it
  without a library. If a resource ever needs array edits, it can
  accept `application/json-patch+json` as a second format.
- **Answer 400 or 403 instead of 401 so no challenge is needed.** That
  would avoid inventing a challenge, but 401 is the only code that
  tells a generic client "authenticate and retry", and changing the
  status of every unauthenticated response would be a breaking change
  across released routes.
- **A bare custom scheme, such as `WWW-Authenticate: Session`.** It
  satisfies the MUST with less text. We preferred the draft's `Cookie`
  scheme because it is self-describing and someone else already wrote
  down what its parameters mean.
- **`application/problem+json` (RFC 9457) for errors.** It is the
  standard error format and integrators may know it. Moving to it
  changes the shape of every error response, a breaking change on
  every released route, for a format our envelope already covers field
  for field (`status`, a human-readable message, a machine-readable
  code, a documentation link). We can adopt it under a future URL
  major or through content negotiation without disturbing `/v1`.
- **Weak ETags, or ETags from `updated_at`.** A version column is
  cheaper than hashing, but our representations include data outside
  the row (a book's content counts, a campaign's member count, the
  viewer's role), so a row timestamp would not change when the body
  does, and a validator that misses changes is worse than none.
  Hashing the bytes is exact and needs no schema change. Weak tags
  would forbid `If-Match`, which requires strong comparison.
- **`Cache-Control: no-store` everywhere.** Simplest and safest, but
  it throws away revalidation: with `private, no-cache`, a browser can
  keep a copy and get a 304 instead of a full catalog page. `no-store`
  stays for account data, where keeping a copy on disk is the risk.

## Consequences

- Reviewers have one document to check API changes against, and each
  rule cites the RFC section it comes from.
- Several fixes are additive and land now: `Location` on 201s, the 401
  challenge, HEAD and OPTIONS, complete `Allow` headers, ETags and
  caching headers, precondition checks on writes, and merge patch on
  unreleased routes.
- Fixes on shipped routes take the deprecation process: the account
  email and password changes move to POST actions, account deletion
  moves its password check into a re-authentication step, the book
  PATCH drops plain JSON, book link PUTs move to 201 on create, and
  resend verification moves to 202. Clients see both forms for at
  least 90 days and a release.
- HEAD, OPTIONS, `Allow`, validators, and caching headers live in
  middleware, so they apply to new routes without per-route code, and
  tests walk the route table so a new route cannot opt out by
  accident.
- Hashing every GET body costs a SHA-256 per response. Bodies are
  small JSON documents, so this is negligible next to the database
  round trip; a route that ever streams large bodies will need its own
  validator.
- New routes follow the White House naming rules from the start, and
  the unreleased invite routes move to them now
  ([#479](https://github.com/iangoodnight/delve-moar/issues/479)). The
  proposed replacements for the account PUTs use noun paths under
  `/v1/auth`
  ([#480](https://github.com/iangoodnight/delve-moar/issues/480),
  [#481](https://github.com/iangoodnight/delve-moar/issues/481)).
- The `Cookie` challenge is our own convention on an unregistered
  scheme. If an IETF scheme for cookie sessions is ever registered, we
  should move to it.
- `Vary: Cookie` and `private` keep shared caches out entirely. Making
  the SRD catalog cacheable by a CDN is future work that first needs
  those routes to stop reading the session outside the parameters that
  need it.

## Links

- [`docs/conventions/http-api.md`](../conventions/http-api.md), the
  rules.
- [#486](https://github.com/iangoodnight/delve-moar/issues/486),
  writing them down, and
  [#472](https://github.com/iangoodnight/delve-moar/issues/472)
  through
  [#485](https://github.com/iangoodnight/delve-moar/issues/485), the
  deviations the audit found.
- [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110),
  [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111),
  [RFC 5789](https://www.rfc-editor.org/rfc/rfc5789),
  [RFC 7396](https://www.rfc-editor.org/rfc/rfc7396).
- [White House Web API Standards](https://github.com/WhiteHouse/api-standards),
  the fallback.
- [draft-broyer-http-cookie-auth-00](https://datatracker.ietf.org/doc/html/draft-broyer-http-cookie-auth-00),
  the `Cookie` authentication scheme.
- ADR [0010](0010-authentication.md), cookie sessions and CSRF.
- [API stability and deprecation policy](../api-stability.md).
