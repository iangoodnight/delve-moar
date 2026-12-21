# Storybook

How stories are written in `apps/web`, and why.

Every story is also a test. `task test:storybook` renders each one in
headless Chromium, runs its play function, and checks the result with
axe. CI does the same in its `Web — stories` job, so a pull request
fails when a story stops rendering, its play function fails, or it
gains an accessibility violation.

## Running the stories

| Command                      | What it does                                       |
| ---------------------------- | -------------------------------------------------- |
| `pnpm storybook`             | Opens the stories in your browser                  |
| `task test:storybook`        | Tests every story                                  |
| `pnpm test:storybook <path>` | Tests the story files whose path contains `<path>` |

The `pnpm` commands run from `apps/web`. The tests need Chromium's
headless shell, a download of over 100 MB that Playwright keeps
outside the repository. `task test:storybook` fetches it when it is
missing, and again when a Playwright update needs a newer one. For the
`pnpm` script, fetch it with
`pnpm exec playwright install --only-shell chromium`: the plain
`playwright install` that Playwright suggests downloads every browser
it supports. `task test`, `pnpm test`, and the git hooks leave the
stories out, so none of them needs a browser.

In Storybook itself, the sidebar's "Run tests" button runs the same
tests, the Interactions tab steps through a play function, and the
Accessibility tab lists what axe found.

## A story file

`<component>.stories.tsx` sits next to its component and uses
Component Story Format 4 (CSF 4):

```tsx
import { expect, within } from "storybook/test";

import preview from "#.storybook/preview";
import {
  DEMO_CAMPAIGN_ID,
  DEMO_MEMBERS,
} from "@/testing/fixtures/campaigns";
import { campaignMembers } from "@/testing/msw/campaigns";

import { CampaignPlayers } from "./campaign-players";

const meta = preview.meta({
  args: { campaignId: DEMO_CAMPAIGN_ID },
  component: CampaignPlayers,
  title: "Features/Campaigns/CampaignPlayers",
});

export const WithPlayers = meta.story({
  parameters: { msw: { handlers: [campaignMembers(DEMO_MEMBERS)] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("quill"),
    ).toBeInTheDocument();
  },
});
```

- **Build on the preview.** Import `preview` from
  `#.storybook/preview`, make the meta with `preview.meta()`, and
  export each story by name as `meta.story()`. There is no default
  export, and no `Meta` or `StoryObj` type to keep in step: the types
  follow from `component`, so a missing or mistyped arg is a type
  error.
- **Give every required prop a value**, in the meta or in the story.
  Args that are not one component's props (a showcase that renders
  several) get a type of their own:
  `preview.type<{ args: ShowcaseArgs }>().meta()`.
- **Name a story for the state it shows:** `WithPlayers`,
  `NoPlayersYet`, `Submitting`.
- **The title is the path in the sidebar:**
  `Features/<Feature>/<Component>` for a feature's component, and
  `Design System/` or `Components/` for a shared one.

Building a shared primitive in Storybook first is encouraged.

## What every story gets

The preview (`.storybook/preview.tsx`) gives every story the
surroundings it has in the app, so a story adds none of these:

- the theme, a router, and the toaster;
- a query client of its own, with the app's settings but no retries,
  so an error state shows at once;
- a session, signed out unless the story says otherwise;
- the values in `.env.example`, whatever a local `.env` says, so every
  checkout and CI see the same story.

A story's own decorators are for layout, such as a maximum width. The
rest is set through `parameters`:

| Parameter               | What it sets                                            | Default         |
| ----------------------- | ------------------------------------------------------- | --------------- |
| `auth.user`             | The signed-in user, such as `DEMO_USER`                 | Signed out      |
| `msw.handlers`          | What the API answers ([Data](#data))                    | No answers      |
| `router.initialEntries` | The URL the story starts at, in an array                | `/`             |
| `a11y.test`             | What a violation does ([Accessibility](#accessibility)) | Fails the story |

## Data

Stories run the app's own API client and queries, and
[MSW](https://mswjs.io/) (Mock Service Worker) answers the requests in
the browser. The loading, empty, and error states are therefore the
ones the app would show. Each story starts with only its own handlers,
so its result never depends on which story ran before it.

- **Answer every API request.** A request with no handler gets a
  network error and fails the story, and the failure names the
  request. It never reaches a running API.
- **Use the shared handlers.** `src/testing/msw` has a file per
  feature, with a function per endpoint that takes the data to answer
  with, such as `campaignMembers(DEMO_MEMBERS)`. Write a one-off
  answer in the story, with `http` from `msw` and the helpers in
  `src/testing/msw/api.ts`: `apiUrl()`, `apiError()`, and
  `noContent()`. For a pending state, answer with `delay('infinite')`.
- **Answer a click's request if the play function clicks**, or if the
  story should work for someone who tries it in Storybook. Without a
  handler, the click shows the component's error state.
- **Use the shared fixtures.** `src/testing/fixtures` holds the
  `DEMO_*` records that stories show, and `demoPage()`, which wraps a
  list as the API does. When an API type changes, its demo data
  changes in one place. Data that only one file needs stays in that
  file.

A story's handlers replace its meta's. When stories share most of
theirs, name the handlers in groups in the meta, and a story can swap
one group and keep the rest:

```tsx
const meta = preview.meta({
  args: { campaignId: DEMO_CAMPAIGN_ID, canManage: true },
  component: CampaignPlayers,
  parameters: {
    msw: {
      handlers: {
        invites: [campaignInvites(DEMO_INVITES)],
        members: [campaignMembers(DEMO_MEMBERS)],
      },
    },
  },
  title: "Features/Campaigns/CampaignPlayers",
});

export const NoInvitesWaiting = meta.story({
  parameters: {
    msw: { handlers: { invites: [campaignInvites([])] } },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("quill"),
    ).toBeInTheDocument();
  },
});
```

## Play functions

A play function brings a story to its state and asserts that it got
there.

- **Wait for the data.** axe scans a story as its play function leaves
  it, or as soon as it renders if there is none. A story that loads
  data needs a play function that waits for that data, even when there
  is nothing to click, or the scan may see only the loading state.
- **Query as the tests do:** by role or label first, and with
  `findBy*` for what appears later.
- **Look for dialogs and menus in `document.body`.** They render
  outside the canvas: `within(document.body).findByRole('dialog')`.
- **Pass `fn()` for a callback prop.** With `args: { onSave: fn() }`,
  the play function can assert on `args.onSave`. Its calls are cleared
  before each story.
- **Import `expect`, `fn`, `userEvent`, and `within` from
  `storybook/test`**, and await every interaction and assertion. A
  failure that is not awaited can be missed.
- **Typing needs a page with focus.** Without it, `userEvent` types
  nothing, and a form submits empty. The test browser always has
  focus. In Storybook, a story that reruns while another window is in
  front does not: click into the page, then press "Reload story".
- **A toast is part of the story.** When a play function raises one,
  axe scans it too, once it has faded in. It renders inside the
  canvas, and it is cleared before the next story.

## Accessibility

axe checks every story, and a violation fails it. The check runs on a
painted page, so it covers what the `vitest-axe` tests cannot compute
in jsdom, color contrast above all.

When a violation cannot be fixed right away, open an issue and mark
the story `'todo'`, with a comment that gives the cause and the issue:

```tsx
export const Default = meta.story({
  // the red button's contrast (#667)
  parameters: { a11y: { test: "todo" } },
});
```

- **A mark quiets the whole story.** Any other violation in it only
  warns too, so mark single stories, never a meta, and remove the mark
  in the change that fixes the issue.
- **Never use `'off'`.** It hides the violation, where `'todo'` still
  reports it.
- **Only the light theme is checked.** The dark theme is part of
  [#596](https://github.com/iangoodnight/delve-moar/issues/596).

## Enforcement

| Rule                                           | Enforced by                                                       |
| ---------------------------------------------- | ----------------------------------------------------------------- |
| a story renders, and its play function passes  | `Web — stories` in CI                                             |
| every API request is answered                  | `Web — stories` in CI                                             |
| no accessibility violation                     | `Web — stories` in CI                                             |
| args match the component's props               | `tsc -b`                                                          |
| `expect` and `userEvent` from `storybook/test` | `storybook/use-storybook-expect`, `use-storybook-testing-library` |
| interactions are awaited                       | `storybook/await-interactions`                                    |
| story names in PascalCase                      | `storybook/prefer-pascal-case`                                    |
| no `name` that repeats the export              | `storybook/no-redundant-story-name`                               |
| `/` between the levels of a title              | `storybook/hierarchy-separator`                                   |
| only stories and tests import `src/testing`    | `boundaries/dependencies`                                         |

Reviewers hold changes to the rest.

## Related

- [Web accessibility strategy](../architecture/web-accessibility.md),
  the other places accessibility is checked.
- [Web style guide](web-style-guide.md), for the code in a story file.
