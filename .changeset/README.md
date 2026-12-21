# Changesets

Each Markdown file here, except this one, is a changeset: the
changelog entries of one pull request, waiting for the next release.
`pnpm release:version` gathers them into a section of
[`CHANGELOG.md`](../CHANGELOG.md), bumps the product version, and
deletes them.
[ADR 0022](../docs/decisions/0022-changesets-changelog.md) has the
reasoning.

## Writing one

Create a file here with any name ending in `.md`, or have
`pnpm changeset` create one, and make it read like this:

```md
---
"delvemoar": patch
---

### Fixed

- Web: below 1024px wide, screen readers read the home link as
  "DelveMoar Home". (#647)
```

- **The bump** is always for `delvemoar`, the product. It is `patch`,
  except in the changeset that closes a phase (`minor`) and in the one
  for 1.0.0 (`major`).
- **The body** is `- ` entries under Keep a Changelog's headings,
  `### Added`, `### Changed`, `### Deprecated`, `### Removed`,
  `### Fixed`, and `### Security`, and nothing else. `pnpm changeset`
  writes your summary as plain text, so turn it into an entry under a
  heading.
- **Entries are for users**, not commit subjects. Start with the app
  (`API:`, `Web:`, or `MCP:`), and end with the issue number.

## When there is nothing to note

A pull request that changes `apps/` needs a changeset even when users
will not notice the change, as with a refactor or a new test. Add an
empty one with `pnpm changeset --empty`.

CI checks this, and the shape of every changeset, in the "Changeset —
check" job. Dependabot's pull requests are exempt.
