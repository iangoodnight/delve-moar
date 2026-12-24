# HTTP API conventions

Every route under `/v1` follows the HTTP RFCs as written:
[RFC 9110](https://www.rfc-editor.org/rfc/rfc9110) (HTTP Semantics),
[RFC 9111](https://www.rfc-editor.org/rfc/rfc9111) (HTTP Caching),
[RFC 5789](https://www.rfc-editor.org/rfc/rfc5789) (PATCH), and
[RFC 7396](https://www.rfc-editor.org/rfc/rfc7396) (JSON Merge Patch).
This guide is the checklist reviewers hold API changes to. It restates
the rules we rely on, cites the section each comes from, and records
the choices the RFCs leave open.
[ADR 0017](../decisions/0017-http-semantics.md) explains those
choices. Where this guide and an RFC disagree, the RFC wins and the
guide has a bug.

The RFCs say little about how to name URLs or shape response bodies.
There we fall back to the
[White House Web API Standards](https://github.com/WhiteHouse/api-standards),
which the pagination envelope and the error envelope already follow.
An RFC always outranks them, and the
[White House rules we do not follow](#white-house-rules-we-do-not-follow)
are listed with the reason.

Section references below are to RFC 9110 unless another RFC is named,
and link to the section on rfc-editor.org.

Changing a route that has shipped in a release goes through the
[deprecation process](../api-stability.md). To see whether a route has
shipped, find the commit that added it and run
`git tag --contains <sha>`.

## URLs

From the White House standards' RESTful URLs section, where RFC 9110
has no rule:

- **Nouns, not verbs.** A path names a resource, and the HTTP method
  says what to do with it. `DELETE /v1/campaign-invites/{inviteId}`,
  not `POST /v1/campaign-invites/{inviteId}/decline`.
- **Collections are plural:** `/v1/books`, `/v1/campaigns`,
  `/v1/campaign-invites`.
- **Singletons are singular.** `/v1/account` is the caller's own
  account and `/v1/auth` holds the caller's sign-in state. Neither
  ever returns a collection, so a plural name would mislead.
- **Shipped auth actions keep their verbs.** The sign-in routes that
  shipped through v0.1.4 (`/v1/auth/login`, `logout`, `signup`,
  `verify-email`, `resend-verification`, `password-reset/confirm`,
  `email-change/confirm`) are actions rather than resources, and stay
  as they are. New routes, under `/auth` included, are nouns:
  `/v1/auth/email-change`, not `/v1/auth/change-email`.
- **No deeper than resource/identifier/resource.** Anything with its
  own identifier gets a top-level URI: an invite is
  `/v1/campaign-invites/{inviteId}`, not
  `/v1/campaigns/{campaignId}/invites/{inviteId}`. The one exception
  is a link, which has no identifier of its own and is named by the
  two resources it joins (`/v1/books/{bookId}/monsters/{monsterId}`,
  `/v1/campaigns/{campaignId}/members/{handle}`). That is what lets a
  client PUT a link to a URI it can build before the link exists.
- **The version leads the path**, as an integer with a `v`: `/v1`. See
  the [API stability policy](../api-stability.md) for when it changes.
- **Filters, search, sorting, and paging are query parameters**, never
  path segments: `/v1/monsters?type=undead&order_by=name:asc`, not
  `/v1/monsters/undead`.
- **Optional expansions are one comma-separated parameter:**
  `?include=book_memberships`.
- **Path segments are lowercase kebab-case:** `/v1/campaign-invites`,
  `/v1/auth/password-reset`.
- **What changes how a client handles the response goes in the URL;
  what does not goes in a header.** The session cookie and the CSRF
  token are headers.

## Methods

| Method  | Safe | Idempotent | We use it for                                                |
| ------- | ---- | ---------- | ------------------------------------------------------------ |
| GET     | yes  | yes        | Reading a resource or a collection                           |
| HEAD    | yes  | yes        | The same as GET, headers only                                |
| OPTIONS | yes  | yes        | Which methods a resource supports                            |
| POST    | no   | no         | Creating in a collection; actions that are not idempotent    |
| PUT     | no   | yes        | Replacing the whole state of a resource; creating a link     |
| PATCH   | no   | no         | Changing part of a resource with a JSON Merge Patch document |
| DELETE  | no   | yes        | Removing a resource or a link                                |

Safe and idempotent are defined in
[9.2.1](https://www.rfc-editor.org/rfc/rfc9110#section-9.2.1) and
[9.2.2](https://www.rfc-editor.org/rfc/rfc9110#section-9.2.2).
Idempotent means that sending the same request twice has the same
effect on the server as sending it once, which is what makes a retry
after a lost response safe. A method's row in this table is a promise
to clients, so a handler never does something its method does not
allow: a GET never writes, and a PUT never sends an email.

### GET and HEAD

- GET never changes state
  ([9.3.1](https://www.rfc-editor.org/rfc/rfc9110#section-9.3.1)).
- Every GET route also answers HEAD, with the same status and headers
  and no content. All general-purpose servers MUST support both
  ([9.1](https://www.rfc-editor.org/rfc/rfc9110#section-9.1),
  [9.3.2](https://www.rfc-editor.org/rfc/rfc9110#section-9.3.2)). HEAD
  is served by middleware from the GET route, so it is never declared
  per route and never appears in the OpenAPI schema.

### OPTIONS

- A plain OPTIONS answers 204 with `Allow`, and with `Accept-Patch`
  when the resource supports PATCH
  ([9.3.7](https://www.rfc-editor.org/rfc/rfc9110#section-9.3.7);
  [RFC 5789 3.1](https://www.rfc-editor.org/rfc/rfc5789#section-3.1)).
- CORS preflights (an OPTIONS carrying
  `Access-Control-Request-Method`) are answered by the CORS
  middleware, not by this rule.

### POST

POST is for two things
([9.3.3](https://www.rfc-editor.org/rfc/rfc9110#section-9.3.3)):

- **Creating a resource in a collection.** `POST /v1/books` creates a
  book. The answer is 201 with `Location` (see
  [Status codes](#status-codes)).
- **Running an action that is not idempotent.** Anything that sends
  mail, issues or consumes a token, starts or ends a session, or
  re-authenticates is a POST, even when it also updates a field. Name
  the action with a noun for what it creates or starts:
  `POST /v1/auth/password-reset` starts a reset, and accepting an
  invite is `POST /v1/campaigns/{campaignId}/members`, which creates
  the membership. See [URLs](#urls) for the auth routes that predate
  this rule.

### PUT

PUT replaces the whole state of the target resource with the
representation in the request
([9.3.4](https://www.rfc-editor.org/rfc/rfc9110#section-9.3.4)).

- The target is a resource GET can read, and the request body has the
  same shape as what GET returns (less read-only fields such as `id`
  and timestamps). A field left out of a PUT is not "unchanged"; to
  change some fields, use PATCH.
- A PUT that creates the resource answers 201. A PUT that replaces it
  answers 200 with the new representation, or 204. Both are MUSTs.
- A PUT is idempotent, so it never sends mail, issues tokens, or
  rotates sessions. A request that does any of those is a POST action.

**Links.** A link between two resources (a monster in a book, a book
enabled on a campaign) is a resource whose representation is empty:

- `PUT` with no content creates the link (201) or confirms it (204).
- `GET` and `HEAD` answer 204 when the link exists and 404 when it
  does not.
- `DELETE` removes it (204). Removing a link that is already gone is
  also 204.

### PATCH

PATCH applies a patch document to the target resource
([RFC 5789 2](https://www.rfc-editor.org/rfc/rfc5789#section-2)). Our
only patch format is JSON Merge Patch, media type
`application/merge-patch+json`
([RFC 7396](https://www.rfc-editor.org/rfc/rfc7396)).

- The request's `Content-Type` is `application/merge-patch+json`.
  Anything else is a 415 that names the accepted type in
  `Accept-Patch`
  ([RFC 5789 2.2](https://www.rfc-editor.org/rfc/rfc5789#section-2.2),
  [RFC 5789 3.1](https://www.rfc-editor.org/rfc/rfc5789#section-3.1)).
- Each member of the patch is applied as RFC 7396
  [section 2](https://www.rfc-editor.org/rfc/rfc7396#section-2)
  describes it, and our schemas add one rule for `null`:

  | Member in the patch                 | Result                     |
  | ----------------------------------- | -------------------------- |
  | Left out                            | Unchanged                  |
  | A value                             | Set to that value          |
  | `null` on a nullable field          | Cleared                    |
  | `null` on a required field          | 422 (it cannot be removed) |
  | A member the resource does not have | 422                        |
  | The document is not a JSON object   | 422                        |

- A successful PATCH answers 200 with the full updated representation,
  the same thing a GET would now return.
- PATCH models type a required field as optional but not nullable
  (Pydantic's `str | SkipJsonSchema[None] = None` plus a validator
  that rejects an explicit `null`), so the schema and the generated
  clients say "may be left out, may not be null".

### DELETE

- DELETE removes the target
  ([9.3.5](https://www.rfc-editor.org/rfc/rfc9110#section-9.3.5)) and
  answers 204.
- A DELETE request has no content. Content in a DELETE has no defined
  meaning, and some clients and intermediaries drop or reject it. A
  deletion that needs proof, such as a password re-check, gets it from
  an earlier request (a re-authentication) rather than from the
  DELETE.

## Status codes

The codes we use, and what each one requires. Headers marked MUST come
from the RFC; the rest are our rules.

| Status | When                                                | Required headers                                                      |
| ------ | --------------------------------------------------- | --------------------------------------------------------------------- |
| 200    | Success with a body                                 |                                                                       |
| 201    | A new resource exists                               | `Location`; `Content-Location` when the body is the new resource      |
| 202    | Accepted, main effect still pending                 |                                                                       |
| 204    | Done, nothing to return                             |                                                                       |
| 304    | Conditional GET or HEAD, client's copy is current   | `ETag`, `Cache-Control`, `Vary`, `Content-Location` as the 200 (MUST) |
| 400    | Malformed request that is not a validation error    |                                                                       |
| 401    | No valid session, or bad sign-in credentials        | `WWW-Authenticate` (MUST)                                             |
| 403    | Signed in but not allowed; CSRF or re-auth failed   |                                                                       |
| 404    | Not found, or exists but the caller may not see it  |                                                                       |
| 405    | Method not supported on this path                   | `Allow` (MUST), listing every supported method, HEAD and OPTIONS too  |
| 409    | Conflicts with the current state                    |                                                                       |
| 412    | A precondition (`If-Match`, `If-None-Match`) failed |                                                                       |
| 413    | Request body over the size limit                    |                                                                       |
| 415    | Request content type not supported                  | `Accept-Patch` on PATCH routes                                        |
| 422    | Well-formed content that fails validation           |                                                                       |
| 429    | Rate limited                                        | `Retry-After`                                                         |

Notes on the ones that need more than a line:

- **201 Created**
  ([15.3.2](https://www.rfc-editor.org/rfc/rfc9110#section-15.3.2)).
  The created resource is identified by `Location`, or, when there is
  none, by the target URI, so a POST that answers 201 without
  `Location` claims to have created the collection. Send `Location`
  with a path-absolute reference
  ([10.2.2](https://www.rfc-editor.org/rfc/rfc9110#section-10.2.2)) to
  a URI that answers GET. When the body is that resource's
  representation, also send `Content-Location` with the same value
  ([8.7](https://www.rfc-editor.org/rfc/rfc9110#section-8.7)), so the
  client can use the body without a second request. A PUT that creates
  its target MUST answer 201
  ([9.3.4](https://www.rfc-editor.org/rfc/rfc9110#section-9.3.4)); the
  target URI already identifies it.
- **202 Accepted**
  ([15.3.3](https://www.rfc-editor.org/rfc/rfc9110#section-15.3.3)).
  Use it when the request's main effect is handed off and not done
  when the response is sent. Queued email is the common case: a
  password-reset request has not reset anything, and has not even sent
  the email yet. The body says what happens next.
- **204 No Content**
  ([15.3.5](https://www.rfc-editor.org/rfc/rfc9110#section-15.3.5)).
  Done, and there is nothing to add. Not for work that is still
  pending; that is a 202.
- **401 Unauthorized**
  ([15.5.2](https://www.rfc-editor.org/rfc/rfc9110#section-15.5.2),
  [11.6.1](https://www.rfc-editor.org/rfc/rfc9110#section-11.6.1)).
  Every 401 MUST carry at least one challenge. Ours describes the
  session cookie ([ADR 0017](../decisions/0017-http-semantics.md)):

  ```text
  WWW-Authenticate: Cookie realm="DelveMoar", form-action="/v1/auth/login", cookie-name=dm_session
  ```

  The shared `AppError` handler adds it to every 401, so routes never
  set it. A signed-in user who may not do something gets a 403, not
  a 401.

- **404 Not Found**. A private resource the caller may not read is a
  404, not a 403, so its existence stays hidden
  ([15.5.4](https://www.rfc-editor.org/rfc/rfc9110#section-15.5.4)
  allows this). A resource the caller can read but not change is
  a 403.
- **405 Method Not Allowed**
  ([15.5.6](https://www.rfc-editor.org/rfc/rfc9110#section-15.5.6),
  [10.2.1](https://www.rfc-editor.org/rfc/rfc9110#section-10.2.1)).
  `Allow` MUST list every method the resource supports. Several routes
  often share one path (GET, PATCH, and DELETE on
  `/v1/books/{bookId}`), so `Allow` is built from every route that
  matches the path, plus HEAD wherever GET is allowed, plus OPTIONS.
- **412 Precondition Failed**
  ([15.5.13](https://www.rfc-editor.org/rfc/rfc9110#section-15.5.13)).
  See [Conditional requests](#conditional-requests). We never require
  a precondition, so we never send 428
  ([RFC 6585 3](https://www.rfc-editor.org/rfc/rfc6585#section-3)).
- **413 Content Too Large**
  ([15.5.14](https://www.rfc-editor.org/rfc/rfc9110#section-15.5.14)).
  No route takes a request body over 64 KiB. Middleware refuses a
  larger one before the route runs, so a caller sees the 413 even
  where a smaller body would get a 401, a 403, or a 404. The limit is
  permanent, so there is no `Retry-After`. Routes never declare the
  413 either: the OpenAPI document gains it on every operation that
  takes a body.
- **415 Unsupported Media Type**
  ([15.5.16](https://www.rfc-editor.org/rfc/rfc9110#section-15.5.16)).
  Content in a format the route does not take is a 415, not a 422: the
  client sent the wrong format, not wrong fields.
- **422 Unprocessable Content**
  ([15.5.21](https://www.rfc-editor.org/rfc/rfc9110#section-15.5.21)).
  The content is in a supported format and parses, but its fields fail
  validation.
- **429 Too Many Requests**
  ([RFC 6585 4](https://www.rfc-editor.org/rfc/rfc6585#section-4)).
  Send `Retry-After` in seconds
  ([10.2.3](https://www.rfc-editor.org/rfc/rfc9110#section-10.2.3)).
  The rate limiter does this for every route that opts in.

## Media types

- **Requests.** POST and PUT bodies are `application/json`; PATCH
  bodies are `application/merge-patch+json`. Content in any other type
  is a 415.
- **Responses** are `application/json`. We serve one format, so we
  disregard `Accept` rather than answering 406, which
  [12.4.1](https://www.rfc-editor.org/rfc/rfc9110#section-12.4.1)
  allows.
- **Errors** under `/v1` use the `ErrorResponse` envelope (`status`,
  `developerMessage`, `userMessage`, `errorCode`, `moreInfo`) as
  `application/json`, whichever layer raised them, including the
  framework's own 404s and 405s. 4xx and 5xx responses SHOULD explain
  the error
  ([15.5](https://www.rfc-editor.org/rfc/rfc9110#section-15.5),
  [15.6](https://www.rfc-editor.org/rfc/rfc9110#section-15.6)); one
  envelope means a client parses every error the same way. The
  envelope is the White House standards' error format, field for
  field.
- **Error status codes** are the specific ones in
  [Status codes](#status-codes). The White House standards suggest
  starting from three (200, 400, 500); RFC 9110 gives each of the
  others a meaning, and some carry required headers, so we use them.

## Response bodies

From the White House standards' Responses and Record limits sections:

- **No values in keys.** A list of tags is
  `[{"id": "125", "name": "Environment"}]`, not
  `{"125": "Environment"}`, so every key is a field name a schema can
  describe.
- **No internal names.** Fields are named for what they mean to a
  client, not for our tables or libraries.
- **Collections are paged with `limit` and `offset`**, with a default
  page size when no limit is sent (20, at most 100). Every list
  answers with the `PaginatedResultset` envelope: the records under
  `data`, and under `metadata` the `resultset` counters (`count`
  across all pages, `offset`, `limit`) and `links` to the previous and
  next page.
- **Metadata describes the result set only**, never the records in it;
  a record's own facts go on the record.
- **Field names are camelCase** in JSON bodies (`isPublic`,
  `errorCode`), matching the error format.

## Caching and validators

### Validators

- Every 200 to a GET or HEAD under `/v1` carries a strong `ETag`
  ([8.8.3](https://www.rfc-editor.org/rfc/rfc9110#section-8.8.3))
  computed from the bytes of the representation, so it changes
  whenever the body does.
- A 200 to a PATCH carries the `ETag` of the updated representation
  and a `Content-Location` naming the target, which says the body is
  that representation
  ([8.7](https://www.rfc-editor.org/rfc/rfc9110#section-8.7)). The tag
  is the one a GET now returns, so a client can send it with its next
  write without reading the resource again.
- We do not send `Last-Modified`. Our representations combine several
  rows, so no single timestamp covers them, and an entity tag is the
  stronger validator
  ([8.8.1](https://www.rfc-editor.org/rfc/rfc9110#section-8.8.1)).

### Conditional requests

- **`If-None-Match` on GET and HEAD**
  ([13.1.2](https://www.rfc-editor.org/rfc/rfc9110#section-13.1.2)).
  Compare with the weak comparison
  ([8.8.3.2](https://www.rfc-editor.org/rfc/rfc9110#section-8.8.3.2)).
  A match, or `*` when the resource exists, is a 304 with no content
  and the `ETag`, `Cache-Control`, `Vary`, and `Content-Location` the
  200 would have carried
  ([15.4.5](https://www.rfc-editor.org/rfc/rfc9110#section-15.4.5)).
- **`If-Match` and `If-None-Match` on writes**
  ([13.1.1](https://www.rfc-editor.org/rfc/rfc9110#section-13.1.1),
  [13.1.2](https://www.rfc-editor.org/rfc/rfc9110#section-13.1.2)). A
  write that receives one MUST evaluate it against the current
  representation and MUST NOT act when it is false; that is a 412.
  `If-Match` uses the strong comparison, `If-None-Match` the weak one.
- **When to evaluate**
  ([13.2.1](https://www.rfc-editor.org/rfc/rfc9110#section-13.2.1),
  [13.2.2](https://www.rfc-editor.org/rfc/rfc9110#section-13.2.2)).
  After the normal checks (session, CSRF, 404, 403) and before acting.
  A request that would fail those checks gets that failure, not a 412.
  Evaluate the fields in the order 13.2.2 gives.
- **`If-Modified-Since` and `If-Unmodified-Since`.** Our resources
  have no modification date, so both are ignored, as
  [13.1.3](https://www.rfc-editor.org/rfc/rfc9110#section-13.1.3) and
  [13.1.4](https://www.rfc-editor.org/rfc/rfc9110#section-13.1.4)
  require.

### Cache-Control and Vary

Our responses depend on the session cookie, and caches do not protect
cookies the way they protect `Authorization`: a shared cache must not
reuse a response to a request with `Authorization` unless told it may
([RFC 9111 3.5](https://www.rfc-editor.org/rfc/rfc9111#section-3.5)),
but nothing stops it from reusing one to a request with a session
cookie. A 200 with no `Cache-Control` is heuristically cacheable
([RFC 9111 4.2.2](https://www.rfc-editor.org/rfc/rfc9111#section-4.2.2)).
So every `/v1` response says how it may be cached:

| Responses                        | `Cache-Control`     | Why                                                                                    |
| -------------------------------- | ------------------- | -------------------------------------------------------------------------------------- |
| `/v1/auth/*` and `/v1/account/*` | `no-store`          | Account data; never written to any cache                                               |
| Everything else under `/v1`      | `private, no-cache` | The browser may keep a copy and revalidates it with the `ETag`; shared caches never do |

The directives are defined in RFC 9111:
[`no-cache`](https://www.rfc-editor.org/rfc/rfc9111#section-5.2.2.4),
[`no-store`](https://www.rfc-editor.org/rfc/rfc9111#section-5.2.2.5),
[`private`](https://www.rfc-editor.org/rfc/rfc9111#section-5.2.2.7).

- `/v1` responses send `Vary: Cookie`, since the session can change
  what they contain
  ([12.5.5](https://www.rfc-editor.org/rfc/rfc9110#section-12.5.5)).
  The CORS middleware adds `Origin`; `Vary` values are merged, never
  overwritten.
- A route can be made shared-cacheable (`public, max-age=...`) only if
  its response does not depend on the session at all. The SRD catalog
  is the candidate, but today it reads the session for
  `include=book_memberships` and the `book` filter.
- Browser clients can read `ETag` and `Location` through CORS
  `Access-Control-Expose-Headers`.

## Deprecations

A shipped route changes through the
[deprecation process](../api-stability.md#deprecation-process).
Besides the OpenAPI `deprecated` flag and the changelog entry, a
response to a request that uses a deprecated behavior says so in its
headers, so a client finds out at runtime:

- **`Deprecation`**
  ([RFC 9745](https://www.rfc-editor.org/rfc/rfc9745)): when the
  deprecation took effect, as a Structured Field Date, `@` followed by
  Unix seconds: `Deprecation: @1796083200`.
- **`Sunset`** ([RFC 8594](https://www.rfc-editor.org/rfc/rfc8594)):
  the earliest date the deprecated behavior may stop, as an HTTP-date:
  `Sunset: Mon, 01 Mar 2027 00:00:00 GMT`. It is a floor: the switch
  lands in the first release after it, and it is never earlier than
  `Deprecation`.
- **`Link`** with `rel="deprecation"` (RFC 9745): the changelog entry
  that announced the deprecation and names the replacement. It is
  appended, so a response's other `Link` values stay.

Only a response that exercises the deprecated behavior carries them: a
book PATCH sent as plain JSON does, one sent as JSON Merge Patch does
not. A client that has moved over sees none of them, so it can alert
on the header.

Each running deprecation is one record in
`apps/api/app/deprecations.py`. A route marks its response with
`mark_deprecated` and documents the headers on the status that can
carry them with `with_deprecation_headers`. Framework 404s and 405s
have no operation to document them on, so this section does. The
change that ends a deprecation removes its record.

## White House rules we do not follow

The standards are archived (their last change was in 2019), and a few
rules do not fit an API that is cookie-authenticated and JSON-only:

- **Format suffixes** (`/v1/monsters.json`). `Content-Type` already
  says what a response is, and RFC 9110 content negotiation
  ([12](https://www.rfc-editor.org/rfc/rfc9110#section-12)) is how a
  client would ask for another format. We serve only JSON, so a suffix
  would add a second URL for every resource and say nothing new.
- **JSONP.** A JSONP response is a script any site can load, and the
  browser sends our session cookie with it, so it would let any page
  read a signed-in user's data. CORS with an origin allowlist is how
  cross-origin clients call the API.
- **A `mock` query parameter.** The standards suggest one on test
  servers. Tests use fixtures and staging runs the real stack, and a
  parameter that must be an error in production is one more thing to
  get wrong per environment.
- **"PUT on a missing element is an error"** (the standards' CRUD
  table). RFC 9110
  [9.3.4](https://www.rfc-editor.org/rfc/rfc9110#section-9.3.4) lets a
  PUT create its target, and links depend on it. The RFC wins.
- **`results` as the list key.** The standards' example puts records
  under `results`; ours are under `data`, which shipped in v0.1.0. The
  rule itself, that a list carries its counters, holds.

## Known deviations

Where the API does not yet follow this guide. Each has an issue, and
routes that have shipped change through the
[deprecation process](../api-stability.md).

| Rule                                                         | Issue                                                                                                                      |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Book PATCH still takes deprecated plain JSON                 | [#475](https://github.com/iangoodnight/delvemoar/issues/475)                                                               |
| Other writes evaluate `If-Match` and `If-None-Match`         | [#494](https://github.com/iangoodnight/delvemoar/issues/494)                                                               |
| Book content link PUTs answer 201 on create                  | [#478](https://github.com/iangoodnight/delvemoar/issues/478)                                                               |
| Account email and password changes are POST actions, not PUT | [#480](https://github.com/iangoodnight/delvemoar/issues/480), [#481](https://github.com/iangoodnight/delvemoar/issues/481) |
| Account deletion takes no DELETE content                     | [#482](https://github.com/iangoodnight/delvemoar/issues/482)                                                               |
| Unsupported request media types are 415                      | [#483](https://github.com/iangoodnight/delvemoar/issues/483)                                                               |
| Framework errors still carry a deprecated `detail` field     | [#484](https://github.com/iangoodnight/delvemoar/issues/484)                                                               |
| Queued email answers 202                                     | [#485](https://github.com/iangoodnight/delvemoar/issues/485)                                                               |

When a fix lands, remove its row in the same PR.

## Related

- [ADR 0017](../decisions/0017-http-semantics.md), the choices this
  guide makes where the RFCs leave room.
- [API stability and deprecation policy](../api-stability.md), how a
  shipped route changes.
- [ADR 0001](../decisions/0001-openapi-as-source-of-truth.md), OpenAPI
  as the source of truth: status codes and headers a route sends
  belong in its OpenAPI responses too.
- [ADR 0010](../decisions/0010-authentication.md), cookie sessions and
  CSRF.
- [White House Web API Standards](https://github.com/WhiteHouse/api-standards),
  the fallback for URLs, response bodies, and errors.
