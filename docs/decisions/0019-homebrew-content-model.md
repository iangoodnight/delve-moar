# 0019. Homebrew content: owned catalog rows, private until shared through books

- Status: accepted
- Date: 2026-12-08, amended 2026-12-14

## Context

Homebrew is the product's thesis, and none of it has shipped yet. The
Phase 1b headline for v0.1.7 is homebrew spells end to end, with a
spellbook each player keeps
([#178](https://github.com/iangoodnight/delve-moar/issues/178)).
Homebrew monsters
([#177](https://github.com/iangoodnight/delve-moar/issues/177)) and
items ([#179](https://github.com/iangoodnight/delve-moar/issues/179))
follow its pattern, so the rules chosen here hold for all three.
Several questions have been open since Phase 1a, and the work since
then has changed some of their premises:

- **How homebrew relates to SRD entries.** An earlier plan let a
  homebrew entry either override an SRD entry by slug or fork one (a
  copy with a `parent_id` and a diff). The three issues now start from
  a blank form, and the quick-create follow-up
  ([#364](https://github.com/iangoodnight/delve-moar/issues/364))
  offers a structural template rather than a copy of an existing
  entry.
- **Edition.** ADR 0016 made `edition` the public axis for SRD content
  and specified `null` for homebrew, but did not say how homebrew
  behaves in edition-filtered lists.
- **Where homebrew lives.** #177 predates books and asks for a
  content-to-campaign association. ADR 0014 replaced that: content
  reaches a campaign only through a book the campaign enables, and one
  authorization module (`app/authz.py`, built on
  `readable_books_predicate`) decides what a user may read.
- **Storage and contract.** The catalog tables already anticipate
  homebrew. Each row has a `source_namespace`, slugs are unique per
  namespace, and migration 003 reserved `user:{user_id}` for homebrew.
  The SRD detail routes accept a `namespace` parameter documented for
  homebrew lookups (`user:{user_id}`), and the CLI exposes it as a
  flag. Any route or field added now is a commitment under `/v1`
  ([API stability policy](../api-stability.md)).

Homebrew is also the first rich, user-written content the API stores
and other users read. Descriptions are Markdown and render through the
same web component as SRD text, and the homebrew issues ask for a
security review of that path before user text reaches it. The `Author`
projection (the public username alone) exists so a user can appear to
others when their homebrew is shared. What others see of the author,
the visibility defaults, and how deletion and export cover homebrew
needed a privacy review.

Reviewing the current code with homebrew in mind found three gaps.
None matters while the tables hold only SRD rows; each becomes an
exposure bug with the first homebrew row:

- The SRD detail routes run no access check on a `namespace` lookup,
  so any caller, signed in or not, could read any homebrew row by
  namespace and slug.
- Adding content to a book checks that the content exists, not that
  the caller may read it. A user could add another user's homebrew,
  given its id, to a book of their own and read it there, and a
  campaign member who has seen an entry's id could keep reading it
  after leaving the campaign.
- The API sets no limit on the size of a request body.

The first draft of this ADR (2026-12-08) put monsters first. It was
amended before acceptance (2026-12-14), when the plan for v0.1.7 moved
spells ahead: a DM and players who use DelveMoar at the table every
week need homebrew spells first, and spells are the flattest of the
three shapes to set the pattern on. That plan raised three questions
the draft did not answer:

- **The player's spellbook.** A player keeps the spells they can cast,
  SRD and their DM's homebrew alike, in a book of their own. The draft
  let homebrew into a book only when the entry's owner owned the book,
  which rules that out.
- **Spells as data.** SRD spells keep casting time, range, and
  duration as free text, with the mechanics (damage, saving throws,
  areas) in loosely typed extra fields that nothing reads. Homebrew in
  that shape could be shown but not checked, filtered, or used by
  later features such as an encounter builder.
- **Formatting and links.** People writing their own descriptions need
  more formatting than SRD text uses, and a link in text one user
  shares with another can lead anywhere.

## Decision

We will store homebrew as owned rows in the existing catalog tables,
author it from a blank page, keep it private until its owner puts it
in a book, and serve it through routes addressed by id plus an opt-in
filter on the catalog lists. Spells come first; monsters and items
follow the same rules. A book holds references to entries its owner
could read when adding them, so a player's spellbook can hold the
spells their DM shares. Spells are written as values, not prose, and
descriptions render through one wider Markdown profile whose links
stay inside the app.

### Authoring: a blank page, no override

- Homebrew in #177, #178, and #179 is written from a blank form. The
  quick-create template (#364) is a skeleton for the content type that
  the web fills in; it copies no entry.
- A homebrew entry never overrides an SRD entry. A user's goblin and
  the SRD goblin are two entries, both listed and each labeled, never
  one hiding the other.
- Forking (copying an entry in order to change it) is deferred to
  public sharing, a later phase that plans fork-to-modify. When it
  lands, a fork is a full copy that records the entry it came from (a
  `basedOn` reference), never a diff against a live parent. A fork of
  an SRD entry adapts CC BY 4.0 material, so the copy carries the SRD
  attribution and states that it was modified.
- Homebrew carries no `contentSource`. An author's own entry has no
  license or upstream source to credit, and `owner` names its author.
  SRD attribution enters homebrew only through a fork.

### Edition

- Homebrew has no edition. Every homebrew response carries
  `edition: null`, as ADR 0016 specified.
- On the catalog lists, `edition` chooses which SRD catalog is listed.
  Homebrew is not filtered by it: a list that includes homebrew
  includes the same homebrew whichever edition it asks for.
- Homebrew monsters and items use the content shape both editions
  share, including the optional fields only 2024 stat blocks use, such
  as bonus actions. Homebrew spells use the spell content shape below,
  which SRD spells carry too.
- If authors later want to label which rules an entry was written for,
  that label is a new optional field. `edition` keeps its meaning: an
  SRD edition, or `null` for homebrew.

### Ownership and access

- Every homebrew row has an owner, and ownership is the root of write
  and delete rights (ADR 0011).
- A new entry is private and in no book. It reaches anyone else only
  when its owner adds it to one of their books and a campaign enables
  that book (ADR 0014), or, in a later phase, when its book is public.
  There is no direct content-to-campaign association; books replace
  that part of #177's original scope.
- New homebrew is not placed in a default book. A book that a campaign
  enables would show every new entry to the campaign's players the
  moment it is saved, while its author may still be preparing it.
- The read rule: a user may read a catalog entry if it is SRD content,
  if they own it, or if it is in a book that the entry's owner owns
  and the user may read. A book owned by anyone else grants nothing by
  itself. It is one predicate in `app/authz.py`, built on
  `readable_books_predicate`, and every query over the content tables
  applies it: catalog lists, homebrew lists and details, book contents
  and counts, and the book filter.
- The write rule: only the owner may change or delete an entry. An
  entry the caller may not read answers 404; one they may read but do
  not own answers 403.
- A book holds references. A user may add an entry to a book they own
  if they may read the entry at that moment; adding one they may not
  read answers 404, as if it did not exist. The book points at the
  entry rather than copying it, so its readers see the entry's current
  text, and only while the read rule allows. A player's spellbook can
  therefore hold SRD spells and the spells their DM shares through a
  campaign.
- A reference grants nothing. A player's own book does not make the
  DM's entry readable, so the entry stops being readable when the DM
  stops sharing it, and enabling that book on a campaign of the
  player's own shares none of the DM's homebrew. A campaign can enable
  only books its own owner owns, so the homebrew a campaign shares is
  always its owner's, and a member's access ends when they leave.
- When an entry in a book stops being readable, the book keeps the
  reference. Its content routes and counts leave the entry out, and
  the book's owner sees it listed as no longer shared (under API,
  below), so it does not vanish without a word. The owner can remove
  it through the usual remove route, which works whether or not they
  may still read the entry. Deleting an entry removes it from every
  book, as before.

### Storage

- Homebrew rows live in the existing `monsters`, `spells`, and `items`
  tables, with a new nullable, indexed `owner_id` that references
  `users` with `ON DELETE CASCADE`. SRD rows have no owner.
- A homebrew row's `source_namespace` is `user:{owner_id}`, as
  migration 003 planned, so the existing unique
  `(slug, source_namespace)` constraint makes slugs unique per owner.
  A check constraint ties owner and namespace together: a row has an
  owner exactly when its namespace is a user namespace.
- On every write, the API derives the row's name, slug, and filter
  columns (such as a spell's `level` and `school`, or a monster's
  `monster_type` and `challenge_rating`) from the submitted content,
  the way the SRD loader derives the filter columns for SRD rows.
- Book membership uses the existing join tables (`book_monsters`,
  `book_spells`, `book_items`) unchanged.
- The SRD loader writes only SRD namespaces. It already upserts on
  `(slug, source_namespace)` within them, and a test pins that
  reloading the SRD leaves homebrew rows untouched.

### Spell content

A spell's rules are stored as values, for homebrew and SRD spells
alike, in a `stats` block inside the spell's content, beside the text
fields the SRD shape has today:

- **The core, required for homebrew:** the casting time (an amount and
  a unit, such as 1 action, 1 bonus action, 1 reaction with the
  trigger that sets it off, or 10 minutes), the range (self, touch, a
  distance in feet or miles, sight, unlimited, or special), the
  components (verbal, somatic, and a material component's text, its
  cost in gold pieces if it has one, and whether the spell consumes
  it), and the duration (instantaneous, a number of rounds, minutes,
  hours, or days that may be "up to", until dispelled, until dispelled
  or triggered, or special). Level, school, concentration, ritual, and
  classes are values in the SRD shape already and stay where they are.
- **Mechanics, optional:** an attack (melee or ranged), a saving throw
  (the ability, and whether a success halves the effect, negates it,
  or does what the text describes), damage (a list of dice
  expressions, each with a damage type), healing (a dice expression),
  an area (a shape the SRD uses, such as a cone, cube, cylinder,
  emanation, line, or sphere, and its size in feet), scaling for
  damage and healing (a table by slot level or by character level, as
  the SRD data gives it), and the conditions the spell can apply.
- **The narrative stays Markdown:** the description and "At Higher
  Levels".
- **Special is always available.** A casting time, range, or duration
  that does not fit the values above is `special`, with its text, so
  no spell is forced into a shape that misstates it.
- **One shape out.** The API derives the display strings readers get
  today (a `castingTime` of "1 action", a `range` of "150 feet",
  `components` and `material`, `duration`) from `stats` whenever
  homebrew is written, so a reader that knows the SRD shape reads
  homebrew unchanged. For homebrew they are read-only: a write sets
  `stats`, never the strings.
- **SRD spells gain the same values,** additively under `/v1`. The
  loader maps the fields the SRD data already carries (damage, saving
  throw, area, attack type, healing) and parses casting time, range,
  duration, and material cost from their text, which the upstream
  keeps as strings. The original fields stay as they are, with `stats`
  beside them. Damage is a list from the start: the 2014 data gives a
  list, and the 2024 data a single object.
- **Validated values:** levels from 0 to 9, enums for units, shapes,
  abilities, and damage types, bounded amounts, dice expressions in a
  small grammar (such as `8d6` or `1d8 + MOD`), and classes from the
  SRD's list. The input limits below apply too.
- **Versioned.** Stored spell content records the version of its
  shape, so a later change can migrate the rows or read both versions.
- **Filter columns:** `level` and `school`, as today, plus
  `concentration`, `ritual`, and the classes, derived from the content
  on every write, so the lists can filter on them
  ([#624](https://github.com/iangoodnight/delve-moar/issues/624) adds
  `class`).

The OpenAPI document fixes the exact field names when #178 adds the
collection. For example, Fireball's `stats` carries a casting time of
1 action, a range of 150 feet, verbal, somatic, and material
components, an instantaneous duration, a Dexterity save that halves
the damage, 8d6 fire damage scaling by slot level, and a 20-foot
sphere.

### API

Homebrew gets its own collections, addressed by id, and joins the
catalog lists only when a client asks for it.

- **Collections.** `/v1/homebrew-spells` first, then
  `/v1/homebrew-monsters` and `/v1/homebrew-items`, follow the
  [HTTP conventions](../conventions/http-api.md):
  - `POST /v1/homebrew-spells` creates an entry and answers 201 with
    `Location` and `Content-Location`.
  - `GET /v1/homebrew-spells` lists the homebrew the caller may read,
    with `scope=all` (the default) or `scope=owned` as on books, plus
    the catalog list's search, filters, and ordering.
  - `GET`, `PUT`, `PATCH` (JSON Merge Patch), and `DELETE` on
    `/v1/homebrew-spells/{spellId}`, with ETags and `If-Match`.
- **Representation.** The writable state of an entry is its content,
  in the shape the SRD detail returns: for a spell, with its rules in
  `stats`; for a monster, its stat block. `id`, `name`, `slug`,
  `edition`, the summary's filter values (a spell's `level` and
  `school`, a monster's `monsterType` and `challengeRating`), `owner`,
  and the timestamps are read-only, and so are a spell's display
  strings; the name, slug, filter values, and display strings are
  derived from the content. A PUT takes what a GET returns, less the
  read-only fields. The slug labels an entry but does not address it.
- **Catalog lists.** `GET /v1/monsters`, `/v1/spells`, and `/v1/items`
  gain an optional `source` parameter. `source=srd`, the default,
  returns exactly what the lists return today. `source=all` adds the
  homebrew the caller may read to the same page, ordering, and count.
  `search`, the filters (`type`, `cr_min`, `cr_max`, and the spell and
  item equivalents), `book`, `order_by`, and `include` apply to
  homebrew rows as they do to SRD rows. Until books can be public, an
  anonymous caller can read no homebrew, so for them `all` returns
  what `srd` does.
- **The "yours" marker.** Content summaries and details gain `owner`:
  the `Author` projection on homebrew, `null` on SRD content. It is
  set for every reader, so a client can mark the caller's own entries
  and name the author of entries shared with them.
- **Books.** The book content routes (`GET /v1/books/{bookId}/spells`
  and the like) already list every entry in a book, in any edition
  (ADR 0016). They now list the homebrew in a book too, with
  `edition: null` and `owner` set, but only what the caller may read
  now, and the book's counts count the same. For its owner, the book
  detail also lists the entries the book holds that they may no longer
  read, by type and id and nothing else, so a client can show them as
  no longer shared and offer to remove them; for anyone else that list
  is empty. Adding an entry checks that the caller may read it;
  removing one does not.
- **`namespace`.** The `namespace` parameter on the SRD detail routes
  is deprecated through the
  [deprecation process](../api-stability.md#deprecation-process). (The
  CLI's `--namespace` flag leaves with the CLI,
  [#621](https://github.com/iangoodnight/delve-moar/issues/621).)
  Homebrew lives at its id route, and an internal user id has no place
  in a URL. Until the parameter is removed, a homebrew namespace keeps
  answering 404, as it always has, so the parameter never becomes a
  second read path for homebrew. SRD namespaces keep working until
  removal; `edition` replaces them.

Under `/v1`, this commits us to the homebrew collections and their
item routes, `source` on the catalog lists, `owner` on content
summaries and details, homebrew rows in book content listings and the
owner's list of entries no longer readable, `stats` on every spell,
the 413 and 409 answers below, and the homebrew fields in the account
export. `edition: null` for homebrew was already part of the contract.

### Markdown and input limits

Homebrew descriptions are Markdown and render through the web's
`<Markdown>` component, under one profile for SRD and user text. The
review for #177 found the component safe for user text, and the
profile widens its formatting while narrowing its links
([#623](https://github.com/iangoodnight/delve-moar/issues/623)):

- **What renders:** paragraphs, emphasis, strong text, strikethrough,
  inline code and fenced code blocks, lists, block quotes, tables,
  horizontal rules, and headings. The shallowest heading in a field
  becomes an h3, since it sits under the page's h2, and deeper ones
  keep their relative depth down to h6 instead of collapsing to two
  levels. ADR 0007 gives H5 and H6 their styles.
- **Links stay inside the app.** A link's URL is resolved against the
  app's origin, and it renders as a link only if it keeps that origin
  and matches a known route, opening in the same tab. Anything else
  renders as its text. The check is by origin, not by prefix:
  `//example.com` and `/\example.com` both start with a slash, and
  browsers send both to another host. No SRD text holds a link, so the
  SRD loses nothing. This replaces the earlier protocol allowlist
  (`http`, `https`, `mailto`, `irc`, `ircs`, `xmpp`) and its new-tab
  links.
- Raw HTML renders as text. The component uses no raw-HTML plugin, and
  react-markdown (version 10) turns any HTML in the source into a text
  node.
- No images, frames, SVG, form elements, task lists, or footnotes are
  allowed, and a disallowed element keeps only its text. The only
  attributes the text can set are a link's `href` and a table cell's
  alignment.
- Names and other plain fields render as text, never as Markdown.

To keep it that way:

- User text never passes through a raw-HTML plugin or
  `dangerouslySetInnerHTML`, and links never leave the app's origin.
- Images stay out of the allowlist for user text. A remote image
  reports every view, with the viewer's address and the time, to
  whoever hosts it.
- A set of injection payloads (script tags, event-handler attributes,
  `javascript:` and `data:` links and autolinks, protocol-relative and
  backslash links, encoded and nested markup, and each element of the
  profile) runs as regression tests on the component.
- The API stores text as written. It validates input but does not
  sanitize or escape it: escaping is the renderer's job, and an API
  that escaped input would corrupt text such as "HP < 10".

Homebrew writes take these limits. A list of entries is a list such as
a monster's actions or special abilities, and a Markdown field stored
as paragraphs counts as one field. For scale, the largest SRD values
are a 46-character name, a description of about 8,200 characters, 8
entries in one list, and a 9 KB record.

| Input                | Limit                             |
| -------------------- | --------------------------------- |
| Name                 | 1 to 100 characters, one line     |
| Each Markdown field  | 10,000 characters                 |
| Each list of entries | 50 entries                        |
| Request body         | 64 KiB, else 413                  |
| Entries per account  | 1,000 per resource type, else 409 |

- A create past the account limit answers 409 with its own error code.
- Control characters are rejected, except newline and tab in Markdown
  fields. PostgreSQL cannot store a NUL in JSONB, and terminal escape
  sequences would reach clients that print text to a terminal, such as
  a command-line client.
- Unknown fields are rejected. The SRD response models accept extra
  fields so upstream data passes through; the write models do not.
- Homebrew writes are rate limited per user with the existing limiter.

### Privacy

- **Author.** `owner` carries the username and nothing else: never the
  email, never the internal user id. Its readers are the owner and the
  members of campaigns that enable one of the owner's books holding
  the entry, and those members already see the owner's username on the
  campaign.
- **URLs.** The web addresses homebrew by id, never by a slug made
  from its name. The analytics script records page paths, and a path
  that held a private entry's name would send that name to the
  analytics provider. Books and campaigns are addressed the same way.
- **Timestamps.** `createdAt` and `updatedAt` are part of the homebrew
  representation and visible to every reader, as they are on books, so
  members can see when the owner last changed an entry.
- **Deletion.** Deleting an entry removes it from every book at once,
  players' spellbooks included, so campaign members lose access
  immediately. Deleting the account deletes all of the account's
  homebrew through the `owner_id` cascade, and its book memberships
  with it. The [data-retention policy](../data-retention.md) says so
  when homebrew ships.
- **Export.** The account export (`GET /v1/account/export`,
  [#280](https://github.com/iangoodnight/delve-moar/issues/280))
  includes the owner's homebrew in full, in the shape the write routes
  take, rather than by id: it is the user's own work, and an id means
  nothing once the account is gone. It covers only homebrew the user
  owns, not entries shared with them: the user's books list their
  entries by id, so another user's homebrew in them is exported by
  reference, never in full.
- **References.** The list of entries a book's owner may no longer
  read gives their type and id and nothing else: no name, no text.

## Considered alternatives

- **Override: shadow an SRD entry by slug.** A user's `goblin` would
  replace the SRD `goblin` in that user's views. It is the smallest
  way to customize an entry, and the namespace design allowed for it.
  We rejected it outright: every catalog read would depend on who
  asks, a reader could no longer see both goblins (the confusion ADR
  0016's labels exist to prevent), and a feature built on replacing
  official entries looks like editing them.
- **Fork now: a copy with `parent_id` and a stored diff.** This was
  the earlier preference, with class and subclass homebrew in mind. We
  deferred it to public sharing. A diff against a live parent changes
  meaning whenever the parent changes (each SRD refresh, the
  conversion of 2024 data to the shared shape), and a fork of SRD
  content brings the license's attribution duties with it. Class and
  subclass homebrew wait for classes to join the catalog; a subclass
  probably references its class rather than copying it, which that
  work will decide.
- **An author-chosen `edition` on homebrew.** It would let an author
  say which rules an entry was written for, and let edition-filtered
  lists include only matching homebrew. We rejected reusing the field:
  ADR 0016 shipped `edition: null` as the homebrew marker, so a client
  that tells homebrew from SRD by it would misread a labeled entry. A
  separate label stays possible.
- **Direct content-to-campaign association, as #177 first described.**
  ADR 0014 replaced it with books, and a second path into a campaign
  would deepen the read predicate for a need books already meet.
- **Place new homebrew in a default book.** ADR 0014 allowed an
  auto-created default book as a landing place for new content; it was
  never built. We rejected it for homebrew: once that book is enabled
  on a campaign, every new entry is visible to players the moment it
  is saved.
- **Separate homebrew tables.** Ownership could be `NOT NULL`, and SRD
  queries could not see homebrew by construction. We did not pick it
  because every book join, the book filter, book memberships, and the
  export would need a second path for each resource, and listing
  homebrew with SRD entries would mean paging across a union of two
  tables. The single read predicate gives the same protection with one
  path.
- **Include homebrew in the catalog lists by default for signed-in
  callers.** It is what the web wants, without a parameter. We did not
  pick it: the lists are documented as one SRD edition's entries, and
  changing what a default request returns is a breaking change under
  the stability policy. The web sends `source=all`.
- **Address homebrew by slug and `namespace=user:{user_id}`, as ADR
  0016 planned.** It needs no new routes. We rejected it because it
  puts the owner's internal user id in every homebrew URL, which the
  `Author` projection exists to avoid, and a web page addressed the
  same way would carry the entry's name in its path. Two other shapes
  did not fit: `/v1/monsters/{monsterId}` collides with
  `/v1/monsters/{slug}`, and `/v1/homebrew/monsters/{monsterId}` makes
  `homebrew` a path segment that is not a resource, where
  `/v1/campaign-invites` set the precedent for a compound collection
  name.
- **A boolean "yours" flag instead of `owner`.** It would mark the
  caller's own entries but not name the author of entries shared with
  them, so a member of two campaigns could not tell whose homebrew is
  whose.
- **Images in user Markdown.** A picture of a monster is a natural
  thing to want. We left images out until there is an upload and
  serving story of our own, because a remote image tells its host who
  viewed the entry and when.
- **Copy a shared entry into the player's account.** A player would
  keep their own copy of the DM's spell. We rejected it: the copy
  freezes text the DM later revises, and it keeps the DM's work in
  other accounts after the DM deletes it or their account, which the
  DM never agreed to. Copying an entry in order to change it waits for
  forking.
- **A campaign spellbook.** A player's book scoped to one campaign,
  which the DM could see. It may come later; a player's own book needs
  no new model.
- **Keep homebrew to its owner's books, as the first draft did.** It
  closes the second gap, but it also rules out the spellbook. The read
  rule closes the gap instead, since a reference grants nothing.
- **Homebrew spells in the SRD's text shape, as the first draft had
  them.** The least work, but text can be shown and not validated,
  filtered, or used by later features, and every spell written as text
  would need converting later.
- **Replace the display strings with values.** Cleaner for new
  readers, but it breaks every current reader of `castingTime`,
  `range`, and `duration` under `/v1`. The values sit beside the
  strings instead.
- **Links to any web address, as the protocol allowlist allowed.**
  Useful for citing a source, but shared homebrew would then carry
  links anywhere, opened by players who trust their DM.
- **A wider Markdown profile for homebrew only.** Two profiles mean
  two sets of tests and two answers to "what renders here?", and SRD
  text loses nothing under the wider one.

## Consequences

**Easier:**

- One read rule covers SRD and homebrew on every route, and book
  sharing works for homebrew with no new join.
- A DM's search shows the SRD and their homebrew together, ordered and
  paged as one list, with their own entries marked.
- Monsters and items reuse the tables, routes, rules, and limits that
  spells establish.
- A player's spellbook holds SRD spells and the spells their DM
  shares, always in their current text.
- Spells can be checked, filtered, and read as data, by the web and by
  later features such as an encounter builder.
- One Markdown profile for all text, with room for structure and no
  way out of the app.
- Default responses do not change; integrators see homebrew only when
  they ask for it.
- Fork, a rules label, public books, and link sharing can each arrive
  later as additions.

**Harder:**

- Every query over the content tables must apply the read rule, and
  one that misses it exposes private homebrew. Each route that reads
  the content tables gets a test that another user's private homebrew
  stays invisible to it.
- A catalog entry has one of two addresses: SRD content by slug and
  edition, homebrew by id. Clients tell them apart by `owner` or
  `edition`, and key their caches on `id`.
- Homebrew can be listed two ways, from its collection or from a
  catalog list with `source=all`, and the API documentation has to say
  which to use when.
- Authors start from a blank form until #364 lands, and cannot fork an
  entry until public sharing does.
- The `namespace` deprecation runs the full notice window, at least 90
  days and one release.
- Homebrew in a 2024 listing may have been written for the 2014 rules,
  and nothing says so until there is a rules label.
- The read rule compares the owner of the book an entry is reached
  through with the entry's owner, a further condition on every content
  query that has to stay indexed.
- A book's listings and counts depend on who asks, and a book can hold
  references its owner can no longer read.
- The SRD loader parses casting time, range, duration, and material
  cost from text, and has to keep `stats` and the strings in step on
  every refresh.
- `stats` is a `/v1` contract for every spell, SRD spells included.
- Internal links need the web's route table, and a link to a page the
  app does not have renders as text.

**New constraints:**

- The content read predicate lives in `app/authz.py`. Content routes
  call it and never build their own access checks (ADR 0011).
- An entry goes into a book only if the book's owner may read it, and
  homebrew is readable only through books its owner owns.
- The SRD loader writes only SRD namespaces.
- User Markdown gets no raw HTML, no links outside the app, and no
  images.
- A spell is written as values; its display strings are derived, never
  written.
- Homebrew URLs in the web carry the entry's id, never a slug.

## Links

- [#178](https://github.com/iangoodnight/delve-moar/issues/178):
  homebrew spells and the player's spellbook, the first work this ADR
  governs;
  [#177](https://github.com/iangoodnight/delve-moar/issues/177) and
  [#179](https://github.com/iangoodnight/delve-moar/issues/179) follow
  it
- [#622](https://github.com/iangoodnight/delve-moar/issues/622): the
  amendment for spells first, references, spell values, and the
  Markdown profile
- [#623](https://github.com/iangoodnight/delve-moar/issues/623): the
  Markdown profile;
  [#624](https://github.com/iangoodnight/delve-moar/issues/624): the
  class filter
- [#364](https://github.com/iangoodnight/delve-moar/issues/364):
  quick-create from a template
- [#153](https://github.com/iangoodnight/delve-moar/issues/153): Phase
  1b scope
- [#249](https://github.com/iangoodnight/delve-moar/issues/249):
  campaign members read shared books in the web, the path players use
  to reach shared homebrew
- [#280](https://github.com/iangoodnight/delve-moar/issues/280):
  account export and deletion
- [#362](https://github.com/iangoodnight/delve-moar/issues/362): link
  sharing
- ADR [0007](0007-web-typography-system.md): the H5 and H6 styles the
  Markdown profile uses
- ADR [0011](0011-campaign-model.md): ownership and the single policy
  module
- ADR [0012](0012-visibility-and-sharing.md): private by default,
  campaign-based sharing
- ADR [0014](0014-book-model.md): books as the only path into a
  campaign. This ADR does not place new homebrew in the default book
  0014 allowed for.
- ADR [0016](0016-srd-editions.md): `edition`, and `null` for
  homebrew. This ADR deprecates the `namespace` parameter that 0016
  kept for homebrew lookups.
- ADR [0017](0017-http-semantics.md) and the
  [HTTP conventions](../conventions/http-api.md)
- [API stability policy](../api-stability.md)
- [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), the
  license of the SRD 5.1 and 5.2
