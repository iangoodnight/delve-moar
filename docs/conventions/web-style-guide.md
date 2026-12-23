# Web style guide

Conventions for `apps/web` and any TypeScript package it consumes
(TypeScript, React, CSS). These are the defaults; when a default makes
the code worse, deviate and note why in a comment so the next reader
sees it was deliberate.

Most rules here are enforced by ESLint or the TypeScript compiler and
cite the rule inline; the [Enforcement](#enforcement) section maps
each one to where it is caught. Architectural boundaries live in
[web-features-layout.md](../architecture/web-features-layout.md);
markdown conventions in
[markdown-style-guide.md](markdown-style-guide.md).

## Functional style

- `const` by default; `let` only for a genuine accumulator; never
  `var`.
- Prefer pure functions and immutable updates (spread for shallow
  copies; avoid in-place `push`/`splice`/`Object.assign` on shared
  values).
- Reach for array methods (`map`/`filter`/`reduce`/`flatMap`/`some`/
  `every`) before loops. `for`/`while` only where the shape genuinely
  doesn't fit: `for await`, generator traversal, or a state machine.
- Don't contort to avoid a `let`. One mutable local in a small helper
  beats a six-line `reduce`.

## Naming

- Files and folders are kebab-case (`check-file`; `__tests__` is the
  one exception). Test files mirror the source: `foo.test.ts` in a
  sibling `__tests__/`.
- Values and functions `camelCase`; types, interfaces, and components
  `PascalCase`; module-scope config constants `UPPER_SNAKE_CASE`
  (`naming-convention`). An object key or a type property may also be
  `UPPER_SNAKE_CASE` or `snake_case`, as a data format names its
  fields, and a name from outside the code keeps its spelling: an HTTP
  header (`ETag`) or a React Router route key (`HydrateFallback`).
  Each such name is listed in `eslint.config.js`.
- Booleans read as predicates: `is`/`has`/`should`/`can` and the like
  (`isDarkMode`, `hasBinding`, `doesRowFollowRow`), functions that
  return one too. A function that does something and reports whether
  it went through starts with `try` (`tryClaimReload`)
  (`unicorn/consistent-boolean-name`).
- A value is named for what it is, not for an action: the mutation
  `useCreateBook()` returns is `bookCreation`, and the schema for
  deleting an account is `accountDeletionSchema`
  (`unicorn/no-non-function-verb-prefix`).
- Names are spelled out (`previous`, `options`, `request`, `index`),
  as `unicorn/name-replacements` asks. `args`, `params`, `props`, and
  `ref` stay short: our libraries give those names.
- Event handlers: `handleX` for the implementation, `onX` for the prop
  (`<Button onClick={handleClick}>`).
- Generic type params: `TPascalCase` when descriptive (`TSchema`,
  `TOutput`); a bare letter is fine when there's one obvious param.
- Props types are `<Component>Props`; options bags are
  `<Function>Options` when shared, plain `Options` when local.
- Prefer `T | undefined` over `T | null` for "missing"; reserve `null`
  for a deliberately-empty meaning.
- No hand-written `enum` (`no-restricted-syntax`). Use `as const` for
  unions and lookup tables: no runtime emit, and real string-literal
  types that line up with API data.

  ```ts
  const STATUSES = ["idle", "loading", "error"] as const;
  type Status = (typeof STATUSES)[number];
  ```

- Verb prefixes carry intent: `getX` is a pure read; use
  `fetchX`/`loadX` for anything with a side effect or an await. Avoid
  vague `doX`/`processX`.

## Types

- `interface` for object shapes (props especially); `type` for unions,
  intersections, mapped/conditional, and utility-wrapped shapes.
- No `any` (`no-explicit-any`). `unknown` when you'll narrow, `never`
  for the unreachable branch.
- No type assertions but `as const` (`consistent-type-assertions`,
  `assertionStyle: 'never'`): a type is proven, not claimed. Narrow a
  value with a guard, from `@goodnight-dev/predicate` where one fits
  (`isRecord`, `isOneOf`, `isKeyOf`); take a library's `any` into a
  variable typed `unknown` (`const body: unknown = response.data`);
  and check data that crosses a boundary against its schema, as the
  MCP server parses the API's bodies with the generated Zod schemas.
- A callback typed to return nothing returns nothing
  (`strict-void-return`): `() => { notify.success('Saved.'); }`, not
  `() => notify.success('Saved.')`.
- An exported function says what it returns
  (`explicit-module-boundary-types`). A component returns
  `ReactElement`, or `ReactElement | null` when it can render nothing;
  a hook returns TanStack Query's `UseQueryResult` or
  `UseMutationResult`, or an interface for what it hands back; and a
  query factory returns `QueryOptionsOf<Data, Key>` or
  `InfiniteQueryOptionsOf<Page, Key>` from `lib/react-query.ts`, so
  its key keeps the data type the cache reads back.
- Types come in through `import type`, a statement of its own (see
  [Imports](#imports)).
- A function cannot change what its caller passed it
  (`prefer-readonly-parameter-types`, in `.ts` files): a parameter's
  type is readonly all the way down, with `readonly` fields,
  `readonly T[]`, and `Readonly<>` around an inline type or a
  `Record`. A type a library hands over or takes back as it is (a
  query client, axios' request config, the mdast tree a remark plugin
  edits, the Sentry event a hook scrubs) is named once in the config's
  `READONLY_ALLOWED`, which says why.
- A type declares its data immutable
  (`functional/type-declaration-immutability`): every type and
  interface is readonly all the way down, with `readonly` members and
  arrays, `Readonly<>` around a flat Zod-inferred shape, and
  `ReadonlyDeep<>` from `@goodnight-dev/types` around a nested one, as
  the MCP server's API types are. A library type a declaration holds
  as it is (React Hook Form's form methods, sonner's toast options, a
  component) is rated in the config's `IMMUTABILITY_OVERRIDES`, which
  says why. A declaration that adds members to a library's own
  interface (axios's, Vitest's) takes a disable comment that says so.
- A component wraps its props in `Readonly<>` at the destructure site,
  even when the fields are already `readonly`. React's and Radix's
  props types are mutable deep inside, so the parameter rule leaves
  `.tsx` files, and the declaration rule types named `*Props`, to
  review.
- The API's types are readonly as generated: openapi-typescript's
  `--immutable` writes every property and array of
  `@delvemoar/api-types` readonly, so a body is read and copied, never
  changed in place.
- With `exactOptionalPropertyTypes`, an optional a caller may set to
  `undefined` is typed `T | undefined`, not bare `T`
  (`features/monsters/api/get-monsters.ts` is the worked example).

### Function signatures

- Two positional args is the sweet spot, and three the most
  (`@typescript-eslint/max-params`). Reach for an options object
  before a third: `f(x, { threshold, includeHidden })`.
- A single options object counts as one arg; use it when there's no
  obvious primary input.
- Never a positional boolean: `f(x, true)` is opaque at the call site.
- Past two positionals is fine only when the name binds each slot
  (`clamp(value, min, max)`) or the last arg is genuinely an options
  bag.

## Comments

Default off. Write one only when the _why_ is non-obvious:

- a hidden constraint (an external system, a race, a runtime quirk);
- an invariant the type system can't express;
- a workaround for an identified bug (link the issue);
- behavior that would surprise a reader who doesn't know the history.

If none apply, the name should carry it. When a comment earns its
place, keep it a short lowercase fragment on one line above the code
(`// gates auth`), not a `/** ... */` wall. Explain why, never what.

- Delete outdated comments on sight; one that contradicts the code is
  worse than none. Fix the code, not the comment.
- No commented-out code; git history is the record.
- `TODO(#123): ...` references an issue. A bare `TODO` fails the lint
  (`unicorn/expiring-todo-comments`).
- A name in a comment is spelled as it is written (`URL`,
  `TypeScript`, `Vite`), and a name that means code goes in backticks,
  which the check skips (`unicorn/comment-content`).
- JSDoc only where it earns its keep: a one-line summary on a widely
  imported `lib/` export or hook, for IDE hover. The type already
  carries the arg and return info; don't restate it.

## React

- Function declarations at module scope, not arrow consts
  (`no-restricted-syntax`); arrows inside bodies and as handlers are
  fine (the compiler memoizes them).
- Props are `Readonly<...>`-wrapped; children are
  `Readonly<ReactNode>`.
- Name the gather `...props` when spreading a component's own props
  onto an element; `...rest` everywhere else.
- Reach for the established primitives before a new one:
  `Column`/`Row` from `components/ui/layout`, typography from
  `components/ui/typography`, Radix Themes for the rest (via the
  `components/ui/*` barrels, not `@radix-ui` directly).
- Local-first: a constant, helper, or component starts in its owning
  feature. Lift to `components/ui`, `hooks`, `utils`, or `constants`
  only on the third real cross-feature use, not the first speculative
  one.

### React Compiler traps

The compiler and StrictMode are on. Three failure modes they
introduce:

- react-hook-form `formState` is a render-time proxy; reading
  `formState.errors` in a memoized parent render-prop goes stale and
  errors never show. Subscribe inside the field (`useController`)
  instead.
- Don't call `setState` synchronously in `useEffect` (flagged as a
  cascade). To sync state to a derived value, use the previous-render
  compare-and-gate pattern;
  `features/monsters/components/monster-filters.tsx` is the worked
  example.
- Don't reassign a variable declared outside a component or hook from
  inside one. In tests, render an inspector component and assert via
  `getByTestId`.

## Async & data

- REST goes through TanStack Query (`useQuery`/`useMutation`); a
  direct `axios` call in a component usually means the data layer was
  skipped.
- Surface state from the hook (`isPending`, `error`, `data`); don't
  shadow it with component state.
- `react-error-boundary` wraps the app (`app/provider.tsx`);
  boundaries fall back to a real UI, not a blank page. Don't
  `try/catch` for control flow.
- No silent catches: a swallowed error gets logged or surfaces through
  the `lib/notifications` notify seam. Bare `catch {}` is out.
- A floating promise is a lint error (`no-floating-promises`), and a
  `void` no longer marks one as handled. The calls that are safe to
  leave are named once in `eslint.config.js`, with the reason:
  TanStack Query's invalidations, prefetches, and `fetchNextPage`, and
  React Router's `navigate`. Destructure `fetchNextPage` from a query
  rather than calling `query.fetchNextPage()`: through the query's
  union of states, the config cannot tell where the call comes from.
- A function that returns a promise is `async`
  (`promise-function-async`) and returns an awaited promise
  (`return-await`), which keeps it in the stack trace.
- A test double that answers with a settled promise awaits
  `Promise.resolve()` first: an `async` function must await something
  (`require-await`), and unicorn rejects returning
  `Promise.resolve(value)` from one.
- No `await` inside a loop (`no-await-in-loop`): independent steps run
  together with `Promise.all`, and steps whose order matters go
  through `@goodnight-dev/async`'s `forEachInSequence` or
  `mapInSequence`.

## Imports

- `perfectionist` owns order: side-effect imports (the stylesheets)
  first, in the order written, which the cascade follows; then
  packages, Node's built-ins among them; then `@/` and `#` subpath
  imports; then `../`; then `./`. A blank line separates the groups,
  each sorts in natural order with case ignored, and a module's
  `import type` sits right before its value import. `pnpm lint:fix`
  applies it; don't reorder by hand.
- A type comes in through `import type`, a statement of its own, never
  as `type` inside a value import's braces (`import { type X, y }`).
  Every type import then has one form, and `verbatimModuleSyntax`
  drops each such statement whole, so an import line says by itself
  whether the build keeps it.
- A file imports a module once, or once for its types and once for its
  values, and a barrel re-exports from a module once
  (`no-duplicate-imports`).
- Named exports by default. Defaults only where a framework demands
  one: route modules (`lazy()`) and config files, Storybook's
  `main.ts` and `preview.tsx` among them.
- A barrel (`index.ts`) exists to serve a real boundary (a feature's
  public surface, a `ui/*` layer), not as a generic shorthand.
  Deep-import past a barrel only to break a cycle.

## Sorting

- `perfectionist` (`recommended-natural`) sorts the rest the same way:
  object keys, interface and type members, unions, JSX props, class
  members, exports, and a module's declarations, in natural order
  (`item2` before `item10`). `pnpm lint:fix` applies it.
- The config keeps an order that carries meaning, with the reason
  beside the rule in `eslint.config.js`: `key` first among JSX props;
  TanStack Query's inference order (`queryFn` before the page-param
  getters, `onMutate` before the callbacks that receive its context);
  Radix responsive values from the smallest breakpoint up; `null` and
  `undefined` last in a union.
- When one literal's order is the point (a test of key order, a tool's
  output), keep it with a disable comment that gives the reason. A
  literal on one line takes `eslint-disable-next-line`; a longer one
  needs a disable and enable pair around it, since a fix sorts the
  lines a next-line directive leaves uncovered.

## CSS & styling

- No inline `style={...}` (CSP). Component-scoped rules go in
  `<component>.module.css`; element and utility defaults in the global
  stylesheet.
- CSS-module class keys are kebab-case, accessed by bracket notation
  (`styles['book-card']`) under `noPropertyAccessFromIndexSignature`.
- Nest state and descendant rules (`&:hover`, `& .child`) inside the
  block they belong to; it reads top-down as one component.
- Reach for a Radix Themes prop before a CSS module
  (`<Grid columns=... gap="3">` ships with the system).
- Override a Radix token by setting the custom property on the wrapper
  class (`.rt-Heading { --font-size-8: ... }`), not on `:root`.
- Use the transition tokens (`--transition-fast`/`-medium`/`-slow`),
  not ad-hoc durations.
- Merge, don't overwrite, an incoming `className`:
  `classNames('h1', className)`.
- Display-only casing goes in CSS (`text-transform: capitalize`), not
  JSX.

## Values

- No magic numbers, tests included
  (`@typescript-eslint/no-magic-numbers`): every number but `-1`, `0`
  and `1` has a name. A status code is an `HttpStatus` name from
  `@goodnight-dev/http`, in an object too, where the rule does not
  look. The rest are `const`s at the narrowest scope that fits, and a
  duration counts a unit: `STALE_MINUTES * MS_PER_MINUTE`. A number in
  an object is named by its key, so a test table takes rows of objects
  (`it.each([{ modifier: '+0', score: 10 }])`), and a count in a test
  comes from the fixture it counts (`toHaveLength(MEMBERS.length)`)
  where it can.
- Numeric separators on literals of four or more digits
  (`unicorn/numeric-separators-style`): `1_000`, not `1000`.
  Hexadecimal digits group by four, as a code point is written:
  `0xd800`.
- Every regular expression takes the `u` flag
  (`require-unicode-regexp`), not `v`: the browsers we build for
  cannot run `v` yet. `eslint-plugin-regexp` checks the patterns
  themselves.

## Tests

- Vitest. `foo.test.ts` in a sibling `__tests__/`. Coverage thresholds
  live in `vitest.config.ts` (see ADR 0008), not here.
- Every page render and every interactive component gets a
  `vitest-axe` `toHaveNoViolations` check; pure presentational
  primitives don't need one.
- Mock the network with `axios-mock-adapter` against the real
  `apiClient` (keeps interceptors and `ApiError` wrapping honest);
  don't `vi.mock('@/lib/api-client')`.
- Fresh `QueryClient` per render with `retry: false`, or
  `createTestQueryClient()` from `testing/setup`.
- RTL query by role: `getBy*` when it must exist, `queryBy*` only to
  assert absence, `findBy*` for what appears after load. Prefer
  `getByRole`/`getByLabelText` over `getByTestId`.
- Don't mutate outer-scope variables from a test component (the
  compiler rule holds in tests too); render an inspector and assert
  via `getByTestId`.
- Every rule of `@vitest/eslint-plugin` runs on the tests, read from
  the plugin, so a rule an update adds is on from that update; the
  fourteen that don't fit are off by name in `eslint.config.js`, each
  with its reason. What that asks of a test:
  - A mock says what it stands in for (`vi.fn<() => void>()`), and a
    module mock takes the `import()` form, which types its factory
    (`vi.mock(import('react-router-dom'), …)`): spread
    `importOriginal()` for what the mock leaves real.
  - `toStrictEqual`, not `toEqual`; `toBe(true)`, not `toBeTruthy()`;
    `toHaveBeenCalledTimes(1)`, not `toHaveBeenCalledOnce()`; and an
    expected call names its arguments, `expect.anything()` included.
  - `await expect(promise).resolves…`, not `expect(await promise)…`,
    and `toThrow` names what it expects (`toThrow(ApiError)`).
  - A test takes one path: no `if` inside an `it`. A guard goes in a
    helper, as `requireQueryFunction` in `testing/setup` does.
  - An `it` title starts lowercase; a `describe` title names its
    subject as the code spells it (`MonsterCard`).
  - A `.only` fails the commit instead of being stripped from it.
  - A test proves its types too: `assert.instanceOf(caught, ApiError)`
    narrows a caught error, `sentJson` in `testing/setup` reads the
    body a request sent, and a stand-in is a whole value (a navigation
    state, an observer entry, a `Response`), never a cast.

## Storybook

Stories have a guide of their own, [storybook.md](storybook.md): the
CSF 4 format, the shared fixtures and MSW handlers, play functions,
and the accessibility check that every story gets.

## Enforcement

Caught before the diff lands:

- **Pre-commit** hooks: Prettier formats and ESLint auto-fixes the
  staged files; anything ESLint cannot fix, warnings included, blocks
  the commit.
- **tsc** (`tsc -b`) with `strict`, `exactOptionalPropertyTypes`,
  `noUncheckedIndexedAccess`, `noPropertyAccessFromIndexSignature`,
  `verbatimModuleSyntax`.
- **CI** on every PR: lint (no `--fix`, zero warnings), type-check,
  tests, the stories in a browser, coverage.

`pnpm lint` only reports; `pnpm lint:fix` applies ESLint's fixes.
`pnpm format` writes Prettier's formatting; `pnpm format:check` only
reports.

| Rule                               | Enforced by                                    |
| ---------------------------------- | ---------------------------------------------- |
| kebab files and folders            | `check-file`                                   |
| import order                       | `perfectionist/sort-imports`                   |
| sorted keys, members, unions       | `perfectionist` (`recommended-natural`)        |
| `import type`, its own statement   | `consistent-type-imports`                      |
| no `type` inside a value import    | `no-restricted-syntax`                         |
| a module imported once             | `no-duplicate-imports`                         |
| module-level function decls        | `no-restricted-syntax`                         |
| no `enum`                          | `no-restricted-syntax`                         |
| no `any`                           | `no-explicit-any` (strict preset)              |
| no casts but `as const`            | `consistent-type-assertions` (`never`)         |
| a void callback returns nothing    | `strict-void-return`                           |
| an export says what it returns     | `explicit-module-boundary-types`               |
| no unhandled promise, `void` too   | `no-floating-promises`, safe calls named       |
| `async` for a promise, awaited     | `promise-function-async`, `return-await`       |
| three parameters at most           | `@typescript-eslint/max-params`                |
| readonly parameters, in `.ts`      | `prefer-readonly-parameter-types`              |
| readonly types, but props          | `functional/type-declaration-immutability`     |
| one naming scheme                  | `naming-convention`                            |
| names in comments as written       | `unicorn/comment-content`                      |
| a TODO names its issue             | `unicorn/expiring-todo-comments`               |
| accessibility                      | `jsx-a11y` (strict)                            |
| hooks rules, compiler              | `react-hooks` (every rule an error)            |
| sorted JSX props, `key` first      | `perfectionist/sort-jsx-props`                 |
| list items have a `key`            | `jsx-key`                                      |
| feature boundaries                 | `boundaries/dependencies`                      |
| Radix/sonner via barrels           | `no-restricted-imports`                        |
| numeric separators                 | `unicorn/numeric-separators-style`             |
| the rest of unicorn                | `unicorn` (`all`, minus named exceptions)      |
| the `u` flag on every pattern      | `require-unicode-regexp`                       |
| regular expressions                | `regexp` (`all`, minus named exceptions)       |
| cyclomatic complexity <= 10        | `complexity`                                   |
| no `await` inside a loop           | `no-await-in-loop`                             |
| no magic numbers, tests included   | `@typescript-eslint/no-magic-numbers`          |
| a disable comment says why         | `eslint-comments/require-description`          |
| no disable that suppresses nothing | `reportUnusedDisableDirectives`                |
| no focused or skipped tests        | `vitest/no-focused-tests`, `no-disabled-tests` |
| every test asserts something       | `vitest/expect-expect`                         |
| every Vitest rule but fourteen     | `@vitest/eslint-plugin`, read from the plugin  |

A disable comment names the rule and gives the reason after `--`:
`// eslint-disable-next-line <rule> -- <reason>`. A reason too long
for one line goes in a block comment,
`/* eslint-disable-next-line <rule> -- <reason> */`, which may wrap.

Review-enforced (no rule): boolean/handler/generic naming,
reduce-before- introducing, `Readonly<>` on props, the React Compiler
traps, no inline styles.

Planned: RTL query preferences (`eslint-plugin-testing-library`).
