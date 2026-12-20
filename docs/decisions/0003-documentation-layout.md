# 0003. Documentation layout: the README, reviewed docs, and local notes

- Status: accepted
- Date: 2026-04-25, amended 2026-12-20

## Context

Project knowledge has three audiences. A first-time visitor needs a
short front door. A contributor who has decided to dig in needs depth
they can trust. Whoever is driving the work needs somewhere for notes
that aren't settled yet: roadmap ideas, open questions, drafts.

Work changes hands, and anyone who picks it up should find its context
in the repository, reviewed with the change, rather than in one
person's notes. But unsettled notes in the reviewed docs would make
those docs slower to scan and harder to trust.

## Decision

Project knowledge lives in three places, each with one job:

- **`README.md`**: the front door. What the project is, a quick start,
  and links into `docs/`. The audience is anyone landing on the
  repository for the first time.
- **`docs/`**: depth. Architecture, conventions, runbooks, the
  glossary, and these decision records, reviewed in pull requests like
  code. The audience is contributors digging in.
- **`.planning/`**: working notes. Roadmap ideas, open questions, and
  drafts. Gitignored and local to each clone, so never committed or
  reviewed. The audience is whoever is driving the work.

A note in `.planning/` that becomes settled, or that another
contributor needs, moves to `docs/` or `README.md` through a pull
request. The goal is for `.planning/` to stay small.

How a piece of work moves from an issue to a pull request is in
[`CONTRIBUTING.md`](../../CONTRIBUTING.md).

## Considered alternatives

- **Everything in `docs/`.** One place to look, but material that has
  not earned a place lands in the reviewed docs, which become slower
  to scan and harder to trust.
- **Planning in GitHub issues and discussions.** Visible to everyone,
  but drafts become public threads, and threads don't follow the
  project's structure. Issues stay the record of each piece of work.
- **A project-management tool (Linear, Notion, or similar).** It adds
  a tool with its own accounts, billing, and access model, for little
  benefit at the project's size. Worth revisiting if collaboration
  grows.

## Consequences

**Easier:**

- A visitor, a contributor, and whoever drives the work each know
  where to look.
- The reviewed docs hold only settled material.
- Notes can stay rough until they are ready, without cluttering the
  repository.

**Harder:**

- Keeping `.planning/` small takes discipline: a settled note has to
  be moved, or it lingers.
- `.planning/` is per clone. Two contributors share notes only by
  moving them into `docs/`.

**New constraints:**

- `.planning/` is never committed; `.gitignore` excludes it.
- Committed docs don't link into `.planning/`: its files exist only in
  a local clone.

## Links

- [`CONTRIBUTING.md`](../../CONTRIBUTING.md), the workflow from issue
  to pull request
- [`docs/README.md`](../README.md#planning-vs-docs-vs-readme), the
  same split, for readers of the docs
- [#661](https://github.com/iangoodnight/delve-moar/issues/661), the
  amendment that narrowed this ADR to the documentation layout
