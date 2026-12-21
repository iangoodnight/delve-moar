# 0016. SRD editions: `edition` is the public axis, namespaces stay internal

- Status: accepted
- Date: 2026-11-29

## Context

The catalog has served one ruleset, the SRD 5.1 (2014 rules). The SRD
5.2 (2024 rules) is out under the same CC BY 4.0 license, and the same
upstream data project publishes it, so we are adding it next to the
2014 content
([#463](https://github.com/iangoodnight/delve-moar/issues/463)). The
two catalogs overlap heavily: most monsters, spells, and items exist
in both, often under the same slug, with different rules. A goblin in
one edition is not the goblin in the other.

The storage model already anticipated this. Every catalog row carries
a `source_namespace` (migration 003), and slugs are unique per
namespace, not globally. The 2014 content lives under `srd-5.1`. Per
[ADR 0014](0014-book-model.md), the SRD catalog is also a system book.

That leaves the public contract open. Clients need to choose a catalog
and to label results, so that a search never silently returns two
goblins. The options below are all ways to express "which ruleset" on
the API.

## Decision

We will expose the ruleset as an **edition**: `"2014"` or `"2024"`.

- The list and detail endpoints for monsters, spells, and items take
  an optional `edition` query parameter. It defaults to `"2014"`, so a
  client that predates editions keeps seeing exactly the catalog it
  always has.
- Every summary and detail response carries an `edition` field
  (`"2014"`, `"2024"`, or `null` for homebrew), so clients can badge
  entries wherever they appear, including in a book that mixes
  editions.
- A list request covers one edition at a time. Book endpoints are not
  filtered by edition; a user's book can hold content from both.
- Internally each edition maps to a namespace (`srd-5.1`, `srd-5.2`)
  and a system book (`SRD 5.1`, `SRD 5.2`), in one registry
  (`app/editions.py`). The namespace is a storage detail. The existing
  `namespace` parameter on the detail endpoints stays for homebrew
  lookups (`user:{id}`); sending it together with `edition` is a
  validation error.
- 2024 payloads are converted at load time to the content shape the
  2014 data established, so both editions share one content contract.
  Fields only the 2024 data has (bonus actions, weapon mastery) are
  added to the contract as optional fields.

## Considered alternatives

- **A `namespace` filter on the list endpoints.** The column already
  exists, so this is the smallest API change. We did not pick it
  because it makes a storage label (`srd-5.2`) part of the public
  contract. Clients would have to know the document version numbering
  rather than the ruleset year players actually use, and any later
  change to how we namespace content would become a breaking change.
- **2024 as a system book, filtered with the existing `?book=`
  parameter.** This needs no new parameter: seed an "SRD 5.2" book and
  let clients filter by its id. We did not pick it as the selection
  mechanism because the default behavior is wrong. A request without
  `book` would have to keep returning only 2014 content (changing that
  is a breaking change), so the book filter could never be the way to
  reach the second catalog without callers knowing a book id up front.
  Responses also would not say which edition an entry belongs to. We
  still create the SRD 5.2 system book, because books are how content
  is collected and shared; it just is not how an edition is selected.
- **Return both editions by default and deduplicate in clients.** We
  rejected it because it changes what every existing list request
  returns, and it pushes the "two goblins" problem onto every client.

## Consequences

- Clients get one stable, human-meaningful axis (`edition`) and an
  explicit label on every entry. Adding a future edition is additive:
  a new registry entry, a new allowed value, and a vendored snapshot.
- The 2014 default is a commitment. Making 2024 the default for
  anonymous requests later is a breaking change under
  [the API stability policy](../api-stability.md) and would go through
  its deprecation process. A per-account preferred edition is a
  client-side choice layered on top, not a change to the server
  default.
- Converting at load time means the loader owns a per-edition
  converter, and some 2024 shapes are flattened into the 2014 ones (a
  spell's single description string becomes paragraphs; armor class
  entries gain a `type`). The vendored-snapshot tests validate every
  converted record against the content schemas, so a refresh that
  breaks the conversion fails in CI.
- Cross-edition views (for example "all goblins in either edition")
  need two requests. We accept that until a concrete use case asks for
  more.

## Links

- [#463](https://github.com/iangoodnight/delve-moar/issues/463):
  ingest the 2024 SRD
- [#354](https://github.com/iangoodnight/delve-moar/issues/354):
  vendor the SRD and load it on every deploy
- [ADR 0014](0014-book-model.md): book model, SRD as a system book
- [ADR 0019](0019-homebrew-content-model.md): homebrew content, with
  `edition: null`. It deprecates the `namespace` parameter this ADR
  kept for homebrew lookups.
- [API stability policy](../api-stability.md)
