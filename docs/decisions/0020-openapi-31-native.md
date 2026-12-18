# 0020. Serve the OpenAPI document as 3.1, as FastAPI builds it

- Status: accepted
- Date: 2026-12-14

## Context

ADR [0005](0005-openapi-30-downgrade.md) had the API convert the
OpenAPI 3.1 document FastAPI builds to 3.0.3 before serving it,
because the Go CLI's generator, `oapi-codegen`, read only 3.0. ADR
0005 called the conversion temporary: it would go once that generator
read 3.1, or once it was replaced.

Two things changed:

- The CLI left the repository on 2026-12-14
  ([#621](https://github.com/iangoodnight/delve-moar/issues/621)), and
  its generator with it. The generators that remain,
  `openapi-typescript` for the TypeScript types and Kubb for the Zod
  schemas, both read 3.1.
- The conversion hid nullability
  ([#585](https://github.com/iangoodnight/delve-moar/issues/585)). In
  3.1 a nullable reference is `anyOf: [{$ref}, {type: "null"}]`. The
  conversion wrote it as the `$ref` with `nullable: true` beside it,
  and OpenAPI 3.0 ignores keywords next to a `$ref`, so the generated
  types said nine nullable object fields were never null. A book's
  `owner`, `null` on a system book, was typed `Author`, and the web
  app read `isSystem` in place of the null check the types did not
  allow.

The fix first proposed in #585 kept 3.0.3 and repaired the conversion,
wrapping each nullable reference as `allOf: [{$ref}]` with
`nullable: true`, the usual 3.0 workaround. With no 3.0-only reader
left, that keeps a translation layer for nobody.

Kubb 4, the Zod generator at the time, kept only the first rule of
each union branch, so 3.1's `anyOf` would have cost the generated Zod
schemas the limits (`maxLength`, `minimum`, `maximum`) on their
nullable fields. Kubb 5 keeps them, and the same change moved the
codegen to Kubb 5
([#398](https://github.com/iangoodnight/delve-moar/issues/398)).

## Decision

**We serve the OpenAPI 3.1 document FastAPI builds, without converting
it to another version.**

- `/openapi.json` reports `openapi: 3.1.0`, and Swagger UI (`/docs`)
  and ReDoc (`/redoc`) render that same document.
- A nullable field is written the way FastAPI and Pydantic write it:
  an `anyOf` with `{"type": "null"}`, around a reference or a type.
- `app.openapi` may add what the routes leave out of the document,
  such as the `WWW-Authenticate` header on every documented 401
  (`apps/api/app/openapi.py`). It does not rewrite the document into
  another version.
- Every generator in the pipeline reads OpenAPI 3.1. Today those are
  `openapi-typescript` (the TypeScript types) and Kubb 5 (the Zod
  schemas).

## Considered alternatives

- **Keep 3.0.3 and fix the conversion**, wrapping each nullable
  reference in `allOf` with `nullable: true`. It fixes #585's types,
  but it keeps the translation layer that ADR 0005 accepted only for
  the CLI, with its upkeep and its surprises, for a reader that no
  longer exists.
- **Serve both 3.0.3 and 3.1.** ADR 0005 rejected two documents for
  the drift between them, and without a 3.0 reader nothing weighs
  against that.
- **Serve 3.1 and normalize it for Kubb 4.** Rewriting each scalar
  nullable as `type: [T, "null"]`, in the API or only on Kubb's input,
  keeps Kubb 4's limits. It is a new translation layer for one
  generator's gap, and Kubb 5 has no such gap.
- **Serve 3.1 and stay on Kubb 4.** Nothing imports the generated Zod
  schemas yet, so the lost limits would not have shown until something
  did, and Kubb 5 had been out for four months.

## Consequences

**Easier:**

- The generated types say `null` wherever the API can send it, so
  `tsc` makes callers handle it. The web app checks a book's `owner`
  for `null` instead of reading `isSystem`, which only stood in for
  it.
- The served document is the one FastAPI's documentation describes.
  Nobody debugging `/openapi.json` needs to know about a conversion,
  and there is no conversion code to maintain.

**Harder:**

- A client generator or tool that reads only OpenAPI 3.0 cannot read
  the document. Integrators who generate clients need 3.1-capable
  tools, and the changelog says so.
- A new generator, or a major upgrade of one, has to be checked
  against 3.1 before it joins the pipeline. Kubb 4 shows the kind of
  gap to look for: it read 3.1, but lost the limits inside an `anyOf`.

**New constraints:**

- What `apps/api/app/openapi.py` adds to the document is
  documentation, within OpenAPI 3.1. Converting the document to
  another version takes a new ADR that supersedes this one.
- `apps/api/tests/test_openapi.py` holds the line: the document
  reports 3.1, no schema carries 3.0's `nullable`, and a book's
  nullable `owner` keeps its `anyOf` with null.

## Links

- Supersedes ADR [0005](0005-openapi-30-downgrade.md), the 3.1 to
  3.0.3 downgrade
- ADR [0001](0001-openapi-as-source-of-truth.md): the OpenAPI document
  as the source of truth for the generated types
- [#585](https://github.com/iangoodnight/delve-moar/issues/585): the
  nullable fields the generated types missed
- [#621](https://github.com/iangoodnight/delve-moar/issues/621): the
  CLI, and its 3.0-only generator, left the repository
- [#398](https://github.com/iangoodnight/delve-moar/issues/398): the
  upgrade to Kubb 5
- Code: `apps/api/app/openapi.py`, and the override at the bottom of
  `apps/api/app/main.py`
- Doc:
  [`docs/architecture/openapi-pipeline.md`](../architecture/openapi-pipeline.md)
