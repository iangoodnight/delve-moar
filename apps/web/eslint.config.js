// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from 'eslint-plugin-storybook';

// @ts-check
import js from '@eslint/js';
import globals from 'globals';
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import vitest from '@vitest/eslint-plugin';
import checkFile from 'eslint-plugin-check-file';
import boundaries from 'eslint-plugin-boundaries';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import perfectionist from 'eslint-plugin-perfectionist';
import unicorn from 'eslint-plugin-unicorn';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

// ---------------------------------------------------------------------------
// Architectural boundary definitions
//
// Layer hierarchy — each layer may only import from layers listed below it:
//
//   app, pages         < route-level composition; orchestrate features
//     features         < isolated vertical slices (cross-feature: blocked)
//       components     < shared presentational components
//         hooks        < shared custom hooks
//           lib        < third-party library wrappers
//           utils      < pure utility functions
//           config     < environment / app configuration
//           types      < shared TypeScript types (no internal imports)
//           assets     < static files (no internal imports)
//           styles     < CSS files (no internal imports)
//           constants  < numeric / string constants (no internal imports)
//
//   testing            < test utilities and story fixtures; unrestricted
//                        (imported by tests and stories, never by app code)
// ---------------------------------------------------------------------------
const BOUNDARY_ELEMENTS = [
  { type: 'app', pattern: 'src/app/**' },
  { type: 'pages', pattern: 'src/pages/**' },
  // capture: ['featureName'] lets the cross-feature rule reference
  // {{ from.element.captured.featureName }}
  { type: 'features', pattern: 'src/features/*/**', capture: ['featureName'] },
  { type: 'components', pattern: 'src/components/**' },
  { type: 'hooks', pattern: 'src/hooks/**' },
  { type: 'lib', pattern: 'src/lib/**' },
  { type: 'utils', pattern: 'src/utils/**' },
  { type: 'config', pattern: 'src/config/**' },
  { type: 'types', pattern: 'src/types/**' },
  { type: 'assets', pattern: 'src/assets/**' },
  { type: 'styles', pattern: 'src/styles/**' },
  { type: 'constants', pattern: 'src/constants/**' },
  { type: 'testing', pattern: 'src/testing/**' },
];

const SHARED_LAYERS = [
  'components',
  'hooks',
  'lib',
  'utils',
  'config',
  'types',
  'assets',
  'styles',
  'constants',
];

// ---------------------------------------------------------------------------
// UI-primitive import guard (issue #208)
//
// Feature and route code consume Radix and sonner through re-export barrels,
// never the upstream packages directly. Enforced as a layered set of
// no-restricted-imports overrides (last-match-wins per rule id):
//
//   1. base: ban @radix-ui/* and sonner everywhere under src (tests exempt)
//   2. radix carve-out: the re-export barrels / wrappers under components/**
//      plus the app-root importers (provider + entry) may import @radix-ui/*;
//      sonner stays banned there.
//   3. sonner carve-out: the notify seam and the AppToaster that owns sonner's
//      config may import sonner; @radix-ui/* stays banned there.
//
// Radix is NOT carved out for all of app/** on purpose: route modules under
// app/routes/ have no direct Radix imports today, so keeping the carve-out to
// the two real app-root files prevents drift. styles.css is a side-effect
// import a barrel cannot replace, which is why this is a carve-out rather than
// a Theme/ThemePanel re-export.
// ---------------------------------------------------------------------------
const RADIX_IMPORT_MESSAGE =
  'Import Radix primitives from a @/components/ui/* re-export, not @radix-ui directly. Add a barrel under src/components/ui/ if one does not exist yet. See docs/architecture/web-features-layout.md.';
const SONNER_IMPORT_MESSAGE =
  'Do not import sonner directly. Use the @/lib/notifications notify seam for toasts (AppToaster owns sonner config). See docs/architecture/web-features-layout.md.';
const RADIX_RESTRICTED = {
  group: ['@radix-ui/**'],
  message: RADIX_IMPORT_MESSAGE,
};
const SONNER_RESTRICTED = { group: ['sonner'], message: SONNER_IMPORT_MESSAGE };

// radix themes' breakpoints, smallest screen first; their widths are in
// src/constants/breakpoints.ts
const BREAKPOINTS = ['initial', 'xs', 'sm', 'md', 'lg', 'xl'];

export default tseslint.config(
  // IGNORED PATHS
  { ignores: ['dist/**', 'coverage/**', 'storybook-static/**'] }, // LINTER OPTIONS
  {
    // a disable directive or inline config that no longer changes anything
    // fails the run instead of lingering
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
      reportUnusedInlineConfigs: 'error',
    },
  }, // TYPESCRIPT
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      ecmaVersion: 'latest',
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // align with verbatimModuleSyntax - always use "import type"
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-import-type-side-effects': 'error',
      // allow void-returning async functions in JSX event handler attributes
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
    },
  }, // REACT
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
      jsxA11y.flatConfigs.strict,
    ],
    plugins: { react },
    settings: { react: { version: 'detect' } },
    rules: {
      // recommended only warns on these three. with the compiler on, a stale
      // dependency list or a component the compiler has to skip is a bug, so
      // they fail whatever warning budget a run allows
      'react-hooks/exhaustive-deps': 'error',
      'react-hooks/incompatible-library': 'error',
      'react-hooks/unsupported-syntax': 'error',
      // react only warns about a missing key at runtime, once per parent
      // component per test file, so a dropped key can pass every test
      'react/jsx-key': [
        'error',
        {
          checkFragmentShorthand: true,
          checkKeyMustBeforeSpread: true,
          warnOnDuplicates: true,
        },
      ],
    },
  }, // SORTING
  {
    files: ['**/*.{ts,tsx}'],
    extends: [perfectionist.configs['recommended-natural']],
    // natural order (item2 before item10), the preset's, for the rules set
    // below too
    settings: { perfectionist: { type: 'natural' } },
    rules: {
      // imports group by where they come from, types beside values: packages,
      // then @/ and # (subpath) imports, then parents, then siblings. side
      // effects (the stylesheets) lead and keep their order
      'perfectionist/sort-imports': [
        'error',
        {
          groups: [
            ['side-effect', 'side-effect-style'],
            [
              'type-builtin',
              'value-builtin',
              'type-external',
              'value-external',
            ],
            ['type-internal', 'value-internal'],
            ['type-parent', 'value-parent'],
            ['type-sibling', 'value-sibling', 'type-index', 'value-index'],
            'ts-equals-import',
            'unknown',
          ],
        },
      ],
      // key says which item of a list the element is rather than configuring
      // it, so it leads
      'perfectionist/sort-jsx-props': [
        'error',
        {
          customGroups: [{ groupName: 'key', elementNamePattern: '^key$' }],
          groups: ['key', 'unknown'],
        },
      ],
      'perfectionist/sort-objects': [
        'error',
        // typescript reads an infinite query's options in order and types the
        // page param getters from queryFn, so they come after it
        {
          useConfigurationIf: {
            callingFunctionNamePattern: '[Ii]nfiniteQuery(?:Options|Data)?$',
          },
          customGroups: [
            {
              groupName: 'page-param-getters',
              elementNamePattern: '^get(?:Next|Previous)PageParam$',
            },
          ],
          groups: ['unknown', 'page-param-getters'],
        },
        // a mutation's context is typed from onMutate, so it comes before the
        // callbacks that receive the context
        {
          useConfigurationIf: {
            callingFunctionNamePattern: '(?:^useMutation|mutationOptions)$',
          },
          customGroups: [
            { groupName: 'on-mutate', elementNamePattern: '^onMutate$' },
            {
              groupName: 'callbacks',
              elementNamePattern: '^on(?:Error|Settled|Success)$',
            },
          ],
          groups: ['unknown', 'on-mutate', 'callbacks'],
        },
        // a radix responsive value reads from the smallest screen up, the
        // order its breakpoints apply in
        {
          useConfigurationIf: {
            allNamesMatchPattern: `^(?:${BREAKPOINTS.join('|')})$`,
          },
          customGroups: BREAKPOINTS.map((name) => ({
            groupName: name,
            elementNamePattern: `^${name}$`,
          })),
          groups: BREAKPOINTS,
        },
        {},
      ],
      // a union with null or undefined reads "a T, or nothing"
      'perfectionist/sort-union-types': [
        'error',
        { groups: ['unknown', 'nullish'] },
      ],
    },
  }, // CODE STYLE
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { unicorn },
    rules: {
      // cyclomatic cap; bump if a legitimately branchy function outgrows it.
      complexity: ['error', 15],
      'unicorn/numeric-separators-style': [
        'error',
        { number: { minimumDigits: 4 } },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'Program > VariableDeclaration > VariableDeclarator[init.type="ArrowFunctionExpression"]',
          message:
            'Prefer a function declaration at the module level. Use `function foo() {}` instead of `const foo = () => {}`.',
        },
        {
          selector: 'TSEnumDeclaration',
          message:
            'Avoid `enum`; use an `as const` object or string-literal union instead (no runtime emit, real literal types).',
        },
      ],
    },
  }, // ARCHITECTURAL BOUNDARIES
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': BOUNDARY_ELEMENTS,
      'boundaries/files': [{ category: 'story', pattern: '**/*.stories.tsx' }],
      // only classify files under src/** - anything else (workspace packages
      // in packages/**, node_modules) is treated as external and exempt.
      'boundaries/include': ['src/**'],
      'import/resolver': {
        typescript: {
          project: './tsconfig.json',
          alwaysTryTypes: true,
        },
      },
    },
    rules: {
      'boundaries/no-unknown-dependencies': 'error',
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            // app + pages: may import from any layer (they orchestrate)
            {
              from: [
                { element: { type: 'app' } },
                { element: { type: 'pages' } },
              ],
              allow: ['features', ...SHARED_LAYERS].map((type) => ({
                to: { element: { type } },
              })),
            },
            // features: shared layers + same-feature files only
            {
              from: { element: { type: 'features' } },
              allow: [
                ...SHARED_LAYERS.map((type) => ({ to: { element: { type } } })),
                {
                  to: {
                    element: {
                      type: 'features',
                      captured: {
                        featureName: '{{ from.element.captured.featureName }}',
                      },
                    },
                  },
                },
              ],
            },
            // components: hooks and below
            {
              from: { element: { type: 'components' } },
              allow: [
                'hooks',
                'lib',
                'utils',
                'config',
                'types',
                'assets',
                'constants',
              ].map((type) => ({ to: { element: { type } } })),
            },
            // hooks: lib and below
            {
              from: { element: { type: 'hooks' } },
              allow: ['lib', 'utils', 'config', 'types', 'constants'].map(
                (type) => ({ to: { element: { type } } }),
              ),
            },
            // lib + utils: config, types, constants
            {
              from: [
                { element: { type: 'lib' } },
                { element: { type: 'utils' } },
              ],
              allow: ['config', 'types', 'constants'].map((type) => ({
                to: { element: { type } },
              })),
            },
            // config: types only
            {
              from: { element: { type: 'config' } },
              allow: [{ to: { element: { type: 'types' } } }],
            },
            // constants: types only (leaf node, no internal imports otherwise)
            {
              from: { element: { type: 'constants' } },
              allow: [{ to: { element: { type: 'types' } } }],
            },
            // testing: unrestricted access (never imported by app code)
            {
              from: { element: { type: 'testing' } },
              allow: ['app', 'pages', 'features', ...SHARED_LAYERS].map(
                (type) => ({ to: { element: { type } } }),
              ),
            },
            // stories also take their data from the shared fixtures in testing
            {
              from: { file: { categories: 'story' } },
              allow: { to: { element: { type: 'testing' } } },
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.test.{ts,tsx}'],
    rules: {
      'boundaries/no-unknown-dependencies': 'off',
      'boundaries/dependencies': 'off',
    },
  }, // UI-PRIMITIVE IMPORT GUARD (#208)
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [RADIX_RESTRICTED, SONNER_RESTRICTED] },
      ],
    },
  },
  {
    files: [
      'src/components/**/*.{ts,tsx}',
      'src/app/provider.tsx',
      'src/main.tsx',
    ],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [SONNER_RESTRICTED] }],
    },
  },
  {
    files: [
      'src/lib/notifications/notify.ts',
      'src/components/ui/toaster/app-toaster.tsx',
    ],
    rules: {
      'no-restricted-imports': ['error', { patterns: [RADIX_RESTRICTED] }],
    },
  }, // FILE NAMING
  {
    plugins: { 'check-file': checkFile },
    rules: {
      'check-file/filename-naming-convention': [
        'error',
        { '**/*.{ts,tsx}': 'KEBAB_CASE' },
        { ignoreMiddleExtensions: true },
      ],
      // Folders must be kebab-case, with one exception: the `__tests__`
      // convention for colocating a directory of test files alongside its
      // siblings (e.g. button.tsx + button.module.css + __tests__/button.test.tsx).
      // The extglob unions the KEBAB_CASE pattern with the literal __tests__.
      'check-file/folder-naming-convention': [
        'error',
        { 'src/**/': '@(__tests__|+([a-z0-9])*(-+([a-z0-9])))' },
      ],
    },
  }, // DIRECTIVE COMMENTS
  comments.recommended,
  {
    rules: {
      // a disable says why: `// eslint-disable-next-line <rule> -- <reason>`
      '@eslint-community/eslint-comments/require-description': 'error',
    },
  }, // TESTS
  {
    files: ['**/*.test.{ts,tsx}'],
    extends: [vitest.configs.recommended],
    rules: {
      'vitest/consistent-test-it': [
        'error',
        { fn: 'it', withinDescribe: 'it' },
      ],
      // type-level tests assert with expectTypeOf, which tsc -b checks
      'vitest/expect-expect': [
        'error',
        {
          assertFunctionNames: [
            'expect',
            'assert',
            'expectTypeOf',
            'assertType',
          ],
        },
      ],
      // recommended only warns on a skipped test
      'vitest/no-disabled-tests': 'error',
      'vitest/no-focused-tests': 'error',
    },
  }, // STORIES
  storybook.configs['flat/recommended'],
  {
    files: ['**/*.stories.tsx'],
    rules: {
      // recommended only warns on these
      'storybook/hierarchy-separator': 'error',
      'storybook/no-redundant-story-name': 'error',
      'storybook/prefer-pascal-case': 'error',
    },
  }, // PRETTIER
  // prettier must be last
  prettier,
);
