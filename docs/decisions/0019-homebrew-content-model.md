# 0019. Homebrew content: owned catalog rows, private until shared through books

- Status: proposed
- Date: 2026-12-08

## Context

Homebrew is the product's thesis, and none of it has shipped yet. The Phase 1b
headline for v0.1.7 is homebrew monsters end to end
([#177](https://github.com/iangoodnight/delve-moar/issues/177)). Homebrew spells
([#178](https://github.com/iangoodnight/delve-moar/issues/178)) and items
([#179](https://github.com/iangoodnight/delve-moar/issues/179)) follow its
pattern, so the shape chosen for monsters is the shape for all three. Several
questions have been open since Phase 1a, and the work since then has changed
some of their premises:

- **How homebrew relates to SRD entries.** An earlier plan let a homebrew entry
  either override an SRD entry by slug or fork one (a copy with a `parent_id`
  and a diff). The three issues now start from a blank form, and the
  quick-create follow-up
  ([#364](https://github.com/iangoodnight/delve-moar/issues/364)) offers a
  structural template rather than a copy of an existing entry.
- **Edition.** ADR 0016 made `edition` the public axis for SRD content and
  specified `null` for homebrew, but did not say how homebrew behaves in
  edition-filtered lists.
- **Where homebrew lives.** #177 predates books and asks for a
  content-to-campaign association. ADR 0014 replaced that: content reaches a
  campaign only through a book the campaign enables, and one authorization
  module (`app/authz.py`, built on `readable_books_predicate`) decides what a
  user may read.
- **Storage and contract.** The catalog tables already anticipate homebrew. Each
  row has a `source_namespace`, slugs are unique per namespace, and migration
  003 reserved `user:{user_id}` for homebrew. The SRD detail routes accept a
  `namespace` parameter documented for homebrew lookups (`user:{user_id}`), and
  the CLI exposes it as a flag. Any route or field added now is a commitment
  under `/v1` ([API stability policy](../api-stability.md)).

Homebrew is also the first rich, user-written content the API stores and other
users read. Descriptions are Markdown and render through the same web component
as SRD text, and the homebrew issues ask for a security review of that path
before user text reaches it. The `Author` projection (the public username alone)
exists so a user can appear to others when their homebrew is shared. What others
see of the author, the visibility defaults, and how deletion and export cover
homebrew needed a privacy review.

Reviewing the current code with homebrew in mind found three gaps. None matters
while the tables hold only SRD rows; each becomes an exposure bug with the first
homebrew row:

- The SRD detail routes run no access check on a `namespace` lookup, so any
  caller, signed in or not, could read any homebrew row by namespace and slug.
- Adding content to a book checks that the content exists, not that the caller
  may read it. A user could add another user's homebrew, given its id, to a book
  of their own and read it there, and a campaign member who has seen an entry's
  id could keep reading it after leaving the campaign.
- The API sets no limit on the size of a request body.

## Decision

We will store homebrew as owned rows in the existing catalog tables, author it
from a blank page, keep it private until its owner puts it in a book, and serve
it through routes addressed by id plus an opt-in filter on the catalog lists.
Monsters come first; spells and items follow the same rules.

### Authoring: a blank page, no override

- Homebrew in #177, #178, and #179 is written from a blank form. The
  quick-create template (#364) is a skeleton for the content type that the web
  fills in; it copies no entry.
- A homebrew entry never overrides an SRD entry. A user's goblin and the SRD
  goblin are two entries, both listed and each labeled, never one hiding the
  other.
- Forking (copying an entry in order to change it) is deferred to public
  sharing, a later phase that plans fork-to-modify. When it lands, a fork is a
  full copy that records the entry it came from (a `basedOn` reference), never a
  diff against a live parent. A fork of an SRD entry adapts CC BY 4.0 material,
  so the copy carries the SRD attribution and states that it was modified.
- Homebrew carries no `contentSource`. An author's own entry has no license or
  upstream source to credit, and `owner` names its author. SRD attribution
  enters homebrew only through a fork.

### Edition

- Homebrew has no edition. Every homebrew response carries `edition: null`, as
  ADR 0016 specified.
- On the catalog lists, `edition` chooses which SRD catalog is listed. Homebrew
  is not filtered by it: a list that includes homebrew includes the same
  homebrew whichever edition it asks for.
- Homebrew uses the content shape both editions share, including the optional
  fields only 2024 stat blocks use, such as bonus actions.
- If authors later want to label which rules an entry was written for, that
  label is a new optional field. `edition` keeps its meaning: an SRD edition, or
  `null` for homebrew.

### Ownership and access

- Every homebrew row has an owner, and ownership is the root of write and delete
  rights (ADR 0011).
- A new entry is private and in no book. It reaches anyone else only when its
  owner adds it to one of their books and a campaign enables that book (ADR
  0014), or, in a later phase, when its book is public. There is no direct
  content-to-campaign association; books replace that part of #177's original
  scope.
- New homebrew is not placed in a default book. A book that a campaign enables
  would show every new entry to the campaign's players the moment it is saved,
  while its author may still be preparing it.
- The read rule: a user may read a catalog entry if it is SRD content, if they
  own it, or if it is in a book they may read. It is one predicate in
  `app/authz.py`, built on `readable_books_predicate`, and every query over the
  content tables applies it: catalog lists, homebrew lists and details, book
  contents, and the book filter.
- The write rule: only the owner may change or delete an entry. An entry the
  caller may not read answers 404; one they may read but do not own answers 403.
- A homebrew entry can be added only to a book its owner owns. SRD entries can
  still be added to any book the caller owns. A campaign can enable only books
  its own owner owns, so the homebrew a campaign shares is always its owner's,
  and a member's access ends when they leave.

### Storage

- Homebrew rows live in the existing `monsters`, `spells`, and `items` tables,
  with a new nullable, indexed `owner_id` that references `users` with
  `ON DELETE CASCADE`. SRD rows have no owner.
- A homebrew row's `source_namespace` is `user:{owner_id}`, as migration 003
  planned, so the existing unique `(slug, source_namespace)` constraint makes
  slugs unique per owner. A check constraint ties owner and namespace together:
  a row has an owner exactly when its namespace is a user namespace.
- On every write, the API derives the row's name, slug, and filter columns (such
  as `monster_type` and `challenge_rating`) from the submitted content, the way
  the SRD loader derives the filter columns for SRD rows.
- Book membership uses the existing join tables (`book_monsters`, `book_spells`,
  `book_items`) unchanged.
- The SRD loader writes only SRD namespaces. It already upserts on
  `(slug, source_namespace)` within them, and a test pins that reloading the SRD
  leaves homebrew rows untouched.

### API

Homebrew gets its own collections, addressed by id, and joins the catalog lists
only when a client asks for it.

- **Collections.** `/v1/homebrew-monsters`, and later `/v1/homebrew-spells` and
  `/v1/homebrew-items`, follow the
  [HTTP conventions](../conventions/http-api.md):
  - `POST /v1/homebrew-monsters` creates an entry and answers 201 with
    `Location` and `Content-Location`.
  - `GET /v1/homebrew-monsters` lists the homebrew the caller may read, with
    `scope=all` (the default) or `scope=owned` as on books, plus the catalog
    list's search, filters, and ordering.
  - `GET`, `PUT`, `PATCH` (JSON Merge Patch), and `DELETE` on
    `/v1/homebrew-monsters/{monsterId}`, with ETags and `If-Match`.
- **Representation.** The writable state of an entry is its content: the stat
  block, in the shape the SRD detail returns. `id`, `name`, `slug`, `edition`,
  `monsterType`, `challengeRating`, `owner`, and the timestamps are read-only;
  the name, slug, and filter values are derived from the content. A PUT takes
  what a GET returns, less the read-only fields. The slug labels an entry but
  does not address it.
- **Catalog lists.** `GET /v1/monsters`, `/v1/spells`, and `/v1/items` gain an
  optional `source` parameter. `source=srd`, the default, returns exactly what
  the lists return today. `source=all` adds the homebrew the caller may read to
  the same page, ordering, and count. `search`, the filters (`type`, `cr_min`,
  `cr_max`, and the spell and item equivalents), `book`, `order_by`, and
  `include` apply to homebrew rows as they do to SRD rows. Until books can be
  public, an anonymous caller can read no homebrew, so for them `all` returns
  what `srd` does.
- **The "yours" marker.** Content summaries and details gain `owner`: the
  `Author` projection on homebrew, `null` on SRD content. It is set for every
  reader, so a client can mark the caller's own entries and name the author of
  entries shared with them.
- **Books.** The book content routes (`GET /v1/books/{bookId}/monsters` and the
  like) already list every entry in a book, in any edition (ADR 0016). They now
  list the homebrew in a book too, with `edition: null` and `owner` set.
- **`namespace`.** The `namespace` parameter on the SRD detail routes is
  deprecated through the
  [deprecation process](../api-stability.md#deprecation-process), and the CLI's
  `--namespace` flag with it. Homebrew lives at its id route, and an internal
  user id has no place in a URL. Until the parameter is removed, a homebrew
  namespace keeps answering 404, as it always has, so the parameter never
  becomes a second read path for homebrew. SRD namespaces keep working until
  removal; `edition` replaces them.

Under `/v1`, this commits us to the homebrew collections and their item routes,
`source` on the catalog lists, `owner` on content summaries and details,
homebrew rows in book content listings, the 413 and 409 answers below, and the
homebrew fields in the account export. `edition: null` for homebrew was already
part of the contract.

### Markdown and input limits

Homebrew descriptions are Markdown and render through the web's `<Markdown>`
component, under the same allowlist as SRD text. The review for #177 found it
safe for user text as it stands:

- Raw HTML renders as text. The component uses no raw-HTML plugin, and
  react-markdown (version 10) turns any HTML in the source into a text node.
- A link URL with a protocol other than `http`, `https`, `mailto`, `irc`,
  `ircs`, or `xmpp` is emptied, so `javascript:` and `data:` links do nothing.
  Links open in a new tab with `rel="noopener noreferrer"`.
- No images, frames, SVG, or form elements are allowed, and a disallowed element
  keeps only its text. The only attributes the text can set are a link's `href`
  and a table cell's alignment.
- Names and other plain fields render as text, never as Markdown.

To keep it that way:

- User text never passes through a raw-HTML plugin or `dangerouslySetInnerHTML`,
  and the URL check is never widened.
- Images stay out of the allowlist for user text. A remote image reports every
  view, with the viewer's address and the time, to whoever hosts it.
- A set of injection payloads (script tags, event-handler attributes,
  `javascript:` and `data:` links and autolinks, encoded and nested markup) runs
  as regression tests on the component.
- The API stores text as written. It validates input but does not sanitize or
  escape it: escaping is the renderer's job, and an API that escaped input would
  corrupt text such as "HP < 10".

Homebrew writes take these limits. A list of entries is a list such as a
monster's actions or special abilities, and a Markdown field stored as
paragraphs counts as one field. For scale, the largest SRD values are a
46-character name, a description of about 8,200 characters, 8 entries in one
list, and a 9 KB record.

| Input                | Limit                             |
| -------------------- | --------------------------------- |
| Name                 | 1 to 100 characters, one line     |
| Each Markdown field  | 10,000 characters                 |
| Each list of entries | 50 entries                        |
| Request body         | 64 KiB, else 413                  |
| Entries per account  | 1,000 per resource type, else 409 |

- A create past the account limit answers 409 with its own error code.
- Control characters are rejected, except newline and tab in Markdown fields.
  PostgreSQL cannot store a NUL in JSONB, and terminal escape sequences would
  reach clients that print text to a terminal, such as the CLI.
- Unknown fields are rejected. The SRD response models accept extra fields so
  upstream data passes through; the write models do not.
- Homebrew writes are rate limited per user with the existing limiter.

### Privacy

- **Author.** `owner` carries the username and nothing else: never the email,
  never the internal user id. Its readers are the owner and the members of
  campaigns that enable a book holding the entry, and those members already see
  the owner's username on the campaign.
- **URLs.** The web addresses homebrew by id, never by a slug made from its
  name. The analytics script records page paths, and a path that held a private
  entry's name would send that name to the analytics provider. Books and
  campaigns are addressed the same way.
- **Timestamps.** `createdAt` and `updatedAt` are part of the homebrew
  representation and visible to every reader, as they are on books, so members
  can see when the owner last changed an entry.
- **Deletion.** Deleting an entry removes it from every book at once, so
  campaign members lose access immediately. Deleting the account deletes all of
  the account's homebrew through the `owner_id` cascade, and its book
  memberships with it. The [data-retention policy](../data-retention.md) says so
  when homebrew ships.
- **Export.** The account export (`GET /v1/account/export`,
  [#280](https://github.com/iangoodnight/delve-moar/issues/280)) includes the
  owner's homebrew in full, in the shape the write routes take, rather than by
  id: it is the user's own work, and an id means nothing once the account is
  gone. It covers only homebrew the user owns, not entries shared with them.

## Considered alternatives

- **Override: shadow an SRD entry by slug.** A user's `goblin` would replace the
  SRD `goblin` in that user's views. It is the smallest way to customize an
  entry, and the namespace design allowed for it. We rejected it outright: every
  catalog read would depend on who asks, a reader could no longer see both
  goblins (the confusion ADR 0016's labels exist to prevent), and a feature
  built on replacing official entries looks like editing them.
- **Fork now: a copy with `parent_id` and a stored diff.** This was the earlier
  preference, with class and subclass homebrew in mind. We deferred it to public
  sharing. A diff against a live parent changes meaning whenever the parent
  changes (each SRD refresh, the conversion of 2024 data to the shared shape),
  and a fork of SRD content brings the license's attribution duties with it.
  Class and subclass homebrew wait for classes to join the catalog; a subclass
  probably references its class rather than copying it, which that work will
  decide.
- **An author-chosen `edition` on homebrew.** It would let an author say which
  rules an entry was written for, and let edition-filtered lists include only
  matching homebrew. We rejected reusing the field: ADR 0016 shipped
  `edition: null` as the homebrew marker, so a client that tells homebrew from
  SRD by it would misread a labeled entry. A separate label stays possible.
- **Direct content-to-campaign association, as #177 first described.** ADR 0014
  replaced it with books, and a second path into a campaign would deepen the
  read predicate for a need books already meet.
- **Place new homebrew in a default book.** ADR 0014 allowed an auto-created
  default book as a landing place for new content; it was never built. We
  rejected it for homebrew: once that book is enabled on a campaign, every new
  entry is visible to players the moment it is saved.
- **Separate homebrew tables.** Ownership could be `NOT NULL`, and SRD queries
  could not see homebrew by construction. We did not pick it because every book
  join, the book filter, book memberships, and the export would need a second
  path for each resource, and listing homebrew with SRD entries would mean
  paging across a union of two tables. The single read predicate gives the same
  protection with one path.
- **Include homebrew in the catalog lists by default for signed-in callers.** It
  is what the web wants, without a parameter. We did not pick it: the lists are
  documented as one SRD edition's entries, and changing what a default request
  returns is a breaking change under the stability policy. The web sends
  `source=all`.
- **Address homebrew by slug and `namespace=user:{user_id}`, as ADR 0016
  planned.** It needs no new routes. We rejected it because it puts the owner's
  internal user id in every homebrew URL, which the `Author` projection exists
  to avoid, and a web page addressed the same way would carry the entry's name
  in its path. Two other shapes did not fit: `/v1/monsters/{monsterId}` collides
  with `/v1/monsters/{slug}`, and `/v1/homebrew/monsters/{monsterId}` makes
  `homebrew` a path segment that is not a resource, where `/v1/campaign-invites`
  set the precedent for a compound collection name.
- **A boolean "yours" flag instead of `owner`.** It would mark the caller's own
  entries but not name the author of entries shared with them, so a member of
  two campaigns could not tell whose homebrew is whose.
- **Images in user Markdown.** A picture of a monster is a natural thing to
  want. We left images out until there is an upload and serving story of our
  own, because a remote image tells its host who viewed the entry and when.

## Consequences

**Easier:**

- One read rule covers SRD and homebrew on every route, and book sharing works
  for homebrew with no new join.
- A DM's search shows the SRD and their homebrew together, ordered and paged as
  one list, with their own entries marked.
- Spells and items reuse the tables, routes, rules, and limits that monsters
  establish.
- Default responses do not change; integrators see homebrew only when they ask
  for it.
- Fork, a rules label, public books, and link sharing can each arrive later as
  additions.

**Harder:**

- Every query over the content tables must apply the read rule, and one that
  misses it exposes private homebrew. Each route that reads the content tables
  gets a test that another user's private homebrew stays invisible to it.
- A catalog entry has one of two addresses: SRD content by slug and edition,
  homebrew by id. Clients tell them apart by `owner` or `edition`, and key their
  caches on `id`.
- Homebrew can be listed two ways, from its collection or from a catalog list
  with `source=all`, and the API documentation has to say which to use when.
- Authors start from a blank form until #364 lands, and cannot fork an entry
  until public sharing does.
- The `namespace` deprecation runs the full notice window, at least 90 days and
  one release.
- Homebrew in a 2024 listing may have been written for the 2014 rules, and
  nothing says so until there is a rules label.

**New constraints:**

- The content read predicate lives in `app/authz.py`. Content routes call it and
  never build their own access checks (ADR 0011).
- Homebrew goes only into books its owner owns.
- The SRD loader writes only SRD namespaces.
- User Markdown gets no raw HTML, no wider URL check, and no images.
- Homebrew URLs in the web carry the entry's id, never a slug.

## Links

- [#177](https://github.com/iangoodnight/delve-moar/issues/177): homebrew
  monsters, the work this ADR governs;
  [#178](https://github.com/iangoodnight/delve-moar/issues/178) and
  [#179](https://github.com/iangoodnight/delve-moar/issues/179) mirror it
- [#364](https://github.com/iangoodnight/delve-moar/issues/364): quick-create
  from a template
- [#153](https://github.com/iangoodnight/delve-moar/issues/153): Phase 1b scope
- [#249](https://github.com/iangoodnight/delve-moar/issues/249): campaign
  members read shared books in the web, the path players use to reach shared
  homebrew
- [#280](https://github.com/iangoodnight/delve-moar/issues/280): account export
  and deletion
- [#362](https://github.com/iangoodnight/delve-moar/issues/362): link sharing
- ADR [0011](0011-campaign-model.md): ownership and the single policy module
- ADR [0012](0012-visibility-and-sharing.md): private by default, campaign-based
  sharing
- ADR [0014](0014-book-model.md): books as the only path into a campaign. This
  ADR does not place new homebrew in the default book 0014 allowed for.
- ADR [0016](0016-srd-editions.md): `edition`, and `null` for homebrew. This ADR
  deprecates the `namespace` parameter that 0016 kept for homebrew lookups.
- ADR [0017](0017-http-semantics.md) and the
  [HTTP conventions](../conventions/http-api.md)
- [API stability policy](../api-stability.md)
- [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), the license of the
  SRD 5.1 and 5.2
