# Markdown style guide

Conventions for markdown across the repo. Prettier formats committed
markdown, so the wrapping rule below is enforced rather than left to
habit: run `task format:docs` to reflow, and a pre-commit hook and the
CI `pre-commit` job keep it consistent.

## Wrapping (the one that matters)

Where the file is read decides how it wraps:

- **Committed repo docs** (ADRs, READMEs, `docs/`, `CONTRIBUTING.md`):
  hard-wrap prose at 70 columns. Prose wraps narrower than code, which
  is 80 (the web Prettier `printWidth` and the API ruff
  `line-length`): a line of about 70 characters is easier to read, and
  a file stays readable side by side in a diff. Prettier enforces it
  with `proseWrap: always` and a `printWidth: 70` override for `*.md`
  in each Prettier config, and `.editorconfig` sets a matching
  `max_line_length`. Lines Prettier cannot break (tables, headings,
  long links) may run longer, and a fenced block in a language
  Prettier knows (`ts`, `tsx`, `json`) is formatted as code at the
  same width.
- **GitHub-surface text** (PR bodies, issue bodies, release notes, and
  PR/issue comments): leave each paragraph on one line, unwrapped.
  This text lives in GitHub, not in a committed file, so Prettier
  never sees it; the GitHub UI soft-wraps it and hand-wrapping renders
  worse there. The PR and issue templates are committed, but their
  text becomes a GitHub body, so Prettier keeps their paragraphs
  unwrapped (`proseWrap: never`).

## Formatting

- Fenced code blocks always carry a language hint (`ts`, `tsx`,
  `bash`, `json`, `text`), even for output samples.
- Headings in sentence case: `## Wrapping`, not `## Wrapping Rules`.
- `-` for bullet lists; `**bold**` and `_italic_`.
- Relative links between docs, absolute URLs for external resources.
