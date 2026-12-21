# Web accessibility strategy

Accessibility is enforced at four layers: static analysis during
authoring, runtime checks during development, assertions in unit
tests, and a check of every Storybook story in a real browser. Each
layer catches different classes of issues.

## The four layers

### 1. Static analysis -- eslint-plugin-jsx-a11y

`eslint-plugin-jsx-a11y` runs on every `*.tsx` file at `strict` level.
It flags missing `alt` attributes, invalid `aria-*` usage,
inaccessible interactive elements, and other WCAG violations that can
be detected statically from JSX.

Runs via `pnpm lint` and blocks CI on failure.

### 2. Development runtime -- @axe-core/react

During local development (`import.meta.env.DEV`), axe-core re-scans
the rendered DOM 1 second after each update and logs any violations to
the browser DevTools console. The guard is statically evaluated by
Vite so the axe code is tree-shaken out of production builds entirely.

To use: run `pnpm dev`, open the app in a browser, open DevTools
console. Violations appear as errors with a rule description and
affected element.

### 3. Unit tests -- vitest-axe

`vitest-axe` exposes an `axe()` helper that wraps axe-core and a
`toHaveNoViolations()` matcher registered in `src/testing/setup.ts`.

Add an a11y assertion to any component test:

```typescript
import { render } from '@testing-library/react';
import { axe } from 'vitest-axe';

it('has no accessibility violations', async () => {
  const { container } = render(<MyComponent />);
  const results = await axe(container);
  expect(results).toHaveNoViolations();
});
```

Runs via `pnpm test` and blocks CI on failure.

### 4. Storybook -- @storybook/addon-a11y

The Storybook a11y addon runs axe-core on every story, as its play
function leaves it. The story tests do this in headless Chromium,
which paints the page, so they cover what jsdom cannot compute, color
contrast above all. A violation fails its story, except in a story
marked for a known issue, where it only warns.
[storybook.md](../conventions/storybook.md#accessibility) has the
rules for those marks.

The tests check the light theme only. Checking the dark theme too is
part of [#596](https://github.com/iangoodnight/delve-moar/issues/596).

To review one story by hand, run `pnpm storybook` and open its
Accessibility tab.

Runs via `pnpm test:storybook` and blocks CI on failure.

## Running the checks

| Command               | What runs                                         |
| --------------------- | ------------------------------------------------- |
| `pnpm lint`           | eslint-plugin-jsx-a11y static rules               |
| `pnpm test`           | vitest-axe assertions                             |
| `pnpm test:storybook` | axe-core on every story, in headless Chromium     |
| `pnpm dev`            | @axe-core/react runtime logging (browser console) |
| `pnpm storybook`      | @storybook/addon-a11y panel                       |

## Where the config lives

| File                                     | Role                                      |
| ---------------------------------------- | ----------------------------------------- |
| `apps/web/eslint.config.js`              | jsx-a11y strict mode                      |
| `apps/web/src/main.tsx`                  | @axe-core/react dev-only initialization   |
| `apps/web/src/testing/setup.ts`          | vitest-axe matcher registration           |
| `apps/web/src/testing/axe-matchers.d.ts` | TypeScript types for toHaveNoViolations   |
| `apps/web/.storybook/main.ts`            | @storybook/addon-a11y addon registration  |
| `apps/web/.storybook/preview.tsx`        | A violation fails its story (`a11y.test`) |
