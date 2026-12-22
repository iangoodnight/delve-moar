import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import js from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import boundaries from 'eslint-plugin-boundaries';
import checkFile from 'eslint-plugin-check-file';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import perfectionist from 'eslint-plugin-perfectionist';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import regexp from 'eslint-plugin-regexp';
// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from 'eslint-plugin-storybook';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import tseslint from 'typescript-eslint';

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
  { pattern: 'src/app/**', type: 'app' },
  { pattern: 'src/pages/**', type: 'pages' },
  // capture: ['featureName'] lets the cross-feature rule reference
  // {{ from.element.captured.featureName }}
  { capture: ['featureName'], pattern: 'src/features/*/**', type: 'features' },
  { pattern: 'src/components/**', type: 'components' },
  { pattern: 'src/hooks/**', type: 'hooks' },
  { pattern: 'src/lib/**', type: 'lib' },
  { pattern: 'src/utils/**', type: 'utils' },
  { pattern: 'src/config/**', type: 'config' },
  { pattern: 'src/types/**', type: 'types' },
  { pattern: 'src/assets/**', type: 'assets' },
  { pattern: 'src/styles/**', type: 'styles' },
  { pattern: 'src/constants/**', type: 'constants' },
  { pattern: 'src/testing/**', type: 'testing' },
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

// what eslint-plugin-regexp's full set only warns about, as errors, so a rule
// an update adds fails the run like the rest
const REGEXP_WARNINGS_AS_ERRORS = Object.fromEntries(
  Object.entries(regexp.configs['flat/all'].rules)
    .filter(([, level]) => level === 'warn')
    .map(([rule]) => [rule, 'error']),
);

// one set of options for the TypeScript rule and the core rule it extends
const MAGIC_NUMBER_OPTIONS = { enforceConst: true, ignore: [-1, 0, 1] };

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
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // types come in through `import type`, a statement of its own that
      // verbatimModuleSyntax erases whole, and the fix writes that form too
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { fixStyle: 'separate-type-imports', prefer: 'type-imports' },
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
    extends: [
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
      jsxA11y.flatConfigs.strict,
    ],
    files: ['**/*.{ts,tsx}'],
    plugins: { react },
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
    settings: { react: { version: 'detect' } },
  }, // SORTING
  {
    extends: [perfectionist.configs['recommended-natural']],
    files: ['**/*.{js,ts,tsx}'],
    rules: {
      // what a file takes from a module is in one place: a module comes in
      // once, or once for its types and once for its values, and a barrel
      // re-exports from it once
      'no-duplicate-imports': [
        'error',
        { allowSeparateTypeImports: true, includeExports: true },
      ],
      // imports group by where they come from: packages (node's built-ins
      // among them), then @/ and # (subpath) imports, then parents, then
      // siblings. side effects (the stylesheets) lead and keep their order,
      // which the cascade depends on. a module's type import sits right
      // before its values, so the pair has one order
      'perfectionist/sort-imports': [
        'error',
        {
          fallbackSort: { type: 'type-import-first' },
          groups: [
            ['side-effect', 'side-effect-style'],
            ['builtin', 'external'],
            'internal',
            'parent',
            ['sibling', 'index'],
            'ts-equals-import',
            'unknown',
          ],
          order: 'asc',
          type: 'natural',
        },
      ],
      // key says which item of a list the element is rather than configuring
      // it, so it leads
      'perfectionist/sort-jsx-props': [
        'error',
        {
          customGroups: [{ elementNamePattern: '^key$', groupName: 'key' }],
          groups: ['key', 'unknown'],
        },
      ],
      'perfectionist/sort-objects': [
        'error',
        // typescript reads an infinite query's options in order and types the
        // page param getters from queryFn, so they come after it
        {
          customGroups: [
            {
              elementNamePattern: '^get(?:Next|Previous)PageParam$',
              groupName: 'page-param-getters',
            },
          ],
          groups: ['unknown', 'page-param-getters'],
          useConfigurationIf: {
            callingFunctionNamePattern: '[Ii]nfiniteQuery(?:Options|Data)?$',
          },
        },
        // a mutation's context is typed from onMutate, so it comes before the
        // callbacks that receive the context
        {
          customGroups: [
            { elementNamePattern: '^onMutate$', groupName: 'on-mutate' },
            {
              elementNamePattern: '^on(?:Error|Settled|Success)$',
              groupName: 'callbacks',
            },
          ],
          groups: ['unknown', 'on-mutate', 'callbacks'],
          useConfigurationIf: {
            callingFunctionNamePattern: '(?:^useMutation|mutationOptions)$',
          },
        },
        // a radix responsive value reads from the smallest screen up, the
        // order its breakpoints apply in
        {
          customGroups: BREAKPOINTS.map((name) => ({
            elementNamePattern: `^${name}$`,
            groupName: name,
          })),
          groups: BREAKPOINTS,
          useConfigurationIf: {
            allNamesMatchPattern: `^(?:${BREAKPOINTS.join('|')})$`,
          },
        },
        {},
      ],
      // a union with null or undefined reads "a T, or nothing"
      'perfectionist/sort-union-types': [
        'error',
        { groups: ['unknown', 'nullish'] },
      ],
    },
    // natural order (item2 before item10), the preset's, for the rules set
    // below too
    settings: { perfectionist: { type: 'natural' } },
  }, // CODE STYLE
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      // a number with a name says what it is and changes in one place:
      // HttpStatus names a status code, and a const the rest, in tests too.
      // -1, 0 and 1 read as themselves
      '@typescript-eslint/no-magic-numbers': ['error', MAGIC_NUMBER_OPTIONS],
      // a function with more than ten paths through it does too much to read at
      // once. one that must, for speed, breaks the rule at its site with the
      // measurement in the reason
      complexity: ['error', { max: 10 }],
      // an await in a loop runs the steps one at a time. when the order is the
      // point, @goodnight-dev/async's forEachInSequence or mapInSequence says
      // so; otherwise Promise.all runs them together
      'no-await-in-loop': 'error',
      'no-restricted-syntax': [
        'error',
        {
          message:
            'Prefer a function declaration at the module level. Use `function foo() {}` instead of `const foo = () => {}`.',
          selector:
            'Program > VariableDeclaration > VariableDeclarator[init.type="ArrowFunctionExpression"]',
        },
        {
          message:
            'Avoid `enum`; use an `as const` object or string-literal union instead (no runtime emit, real literal types).',
          selector: 'TSEnumDeclaration',
        },
        // no rule we run reports a `type` among a value import's names
        {
          message:
            'Import types in an `import type` statement of their own, not with `type` inside a value import.',
          selector:
            'ImportDeclaration[importKind!="type"] > ImportSpecifier[importKind="type"]',
        },
      ],
    },
  },
  {
    // the config file, the one JavaScript file here, holds its numbers to the
    // same rule
    files: ['**/*.js'],
    rules: { 'no-magic-numbers': ['error', MAGIC_NUMBER_OPTIONS] },
  }, // UNICORN
  {
    // every rule unicorn has for javascript and typescript, so a new one
    // arrives with each upgrade. the next block names the ones that are off
    extends: [unicorn.configs.all],
    files: ['**/*.{js,ts,tsx}'],
    rules: {
      // only names in mixed case, like `Github`: `url` and `api` stay lowercase
      'unicorn/comment-content': ['error', { checkUniformCase: false }],
      // a ref that holds a boolean keeps a boolean's name (`hasSubmitted`), and
      // `try` names an action that reports whether it went through
      'unicorn/consistent-boolean-name': [
        'error',
        { prefixes: { try: true }, wrappers: { RefObject: 'current' } },
      ],
      // names our libraries give: react's props and ref, storybook's args, and
      // params, as react router's useParams and the url api's URLSearchParams
      // have them
      'unicorn/name-replacements': [
        'error',
        {
          replacements: {
            args: false,
            params: false,
            props: false,
            ref: false,
          },
        },
      ],
      // separators from four digits (1_000), and hexadecimal in fours, the
      // groups a code point is written in (0xd800 for U+D800)
      'unicorn/numeric-separators-style': [
        'error',
        { hexadecimal: { groupLength: 4 }, number: { minimumDigits: 4 } },
      ],
      // a short doc comment stays on one line, as tsdoc writes it
      'unicorn/single-line-block-comment-style': ['error', 'single-line'],
      // the default of 1 reports a lone `??` inside a try
      'unicorn/try-complexity': ['error', { max: 3 }],
    },
  },
  {
    files: ['**/*.{js,ts,tsx}'],
    name: 'unicorn rules we leave off',
    rules: {
      // a multiline jsx or object body reads well without a `return`
      'unicorn/consistent-arrow-return-style': 'off',
      // checks nothing without a naming pattern, and we have none
      'unicorn/id-match': 'off',
      // the usual form of a doc comment, which editors continue on enter
      'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
      // a feature's index.ts is its public entry (web-style-guide.md)
      'unicorn/no-barrel-files': 'off',
      // the cookie store api it asks for needs safari 18.4 and firefox 140,
      // newer than the browsers we build for, and the csrf cookie is read here
      'unicorn/no-document-cookie': 'off',
      // `className` is react's name, and `newPassword` says what it holds
      'unicorn/no-keyword-prefix': 'off',
      // comments wrap by hand, at 80 columns
      'unicorn/no-manually-wrapped-comments': 'off',
      // react renders null for nothing, and the api sends it
      'unicorn/no-null': 'off',
      // `new URL(url).pathname` reads well without a variable in between
      'unicorn/no-unreadable-new-expression': 'off',
      // `using` needs Symbol.dispose, which not every browser has
      'unicorn/prefer-dispose': 'off',
      // these ask for apis that typescript does not know under our `lib`,
      // es2023, and that not every browser has
      'unicorn/prefer-error-is-error': 'off',
      'unicorn/prefer-iterator-concat': 'off',
      'unicorn/prefer-regexp-escape': 'off',
      'unicorn/prefer-temporal': 'off',
      'unicorn/prefer-uint8array-base64': 'off',
      'unicorn/prefer-uint8array-hex': 'off',
    },
  },
  // REGEXP
  {
    // every rule eslint-plugin-regexp has, so a new one arrives with each
    // upgrade
    extends: [regexp.configs['flat/all']],
    files: ['**/*.{js,ts,tsx}'],
    rules: {
      ...REGEXP_WARNINGS_AS_ERRORS,
      // a regex literal wrapped in `new RegExp` for nothing too
      'prefer-regex-literals': ['error', { disallowRedundantWrapping: true }],
      // `\xa9` and `\u{a9}` are one character, and
      // unicorn/prefer-unicode-code-point-escapes asks for the second, which
      // this rule's default would turn back into the first
      'regexp/hexadecimal-escape': ['error', 'never'],
      // escapes in upper case, as unicorn/escape-case has them, in patterns
      // built from strings with `new RegExp` too, which unicorn reads as text
      'regexp/letter-case': [
        'error',
        { hexadecimalEscape: 'uppercase', unicodeEscape: 'uppercase' },
      ],
      // require-unicode-regexp below asks for the flag; these would ask again
      'regexp/require-unicode-regexp': 'off',
      'regexp/require-unicode-sets-regexp': 'off',
      // under the v flag a class can subtract or intersect, and a stray
      // character in one is a syntax error rather than a silent literal
      'require-unicode-regexp': ['error', { requireFlag: 'v' }],
    },
  },
  {
    // the browsers we build for (vite's default target: chrome 111, firefox
    // 114, safari 16.4) cannot run the v flag, which needs chrome 112,
    // firefox 116, and safari 17. tsconfig.app.json, which checks this code,
    // keeps es2023 for that reason, and typescript rejects v below es2024
    files: ['src/**/*.{ts,tsx}', '.storybook/**/*.{ts,tsx}'],
    ignores: ['.storybook/main.ts'],
    rules: { 'require-unicode-regexp': ['error', { requireFlag: 'u' }] },
  }, // ARCHITECTURAL BOUNDARIES
  {
    files: ['**/*.{ts,tsx}'],
    plugins: { boundaries },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            // app + pages: may import from any layer (they orchestrate)
            {
              allow: ['features', ...SHARED_LAYERS].map((type) => ({
                to: { element: { type } },
              })),
              from: [
                { element: { type: 'app' } },
                { element: { type: 'pages' } },
              ],
            },
            // features: shared layers + same-feature files only
            {
              allow: [
                ...SHARED_LAYERS.map((type) => ({ to: { element: { type } } })),
                {
                  to: {
                    element: {
                      captured: {
                        featureName: '{{ from.element.captured.featureName }}',
                      },
                      type: 'features',
                    },
                  },
                },
              ],
              from: { element: { type: 'features' } },
            },
            // components: hooks and below
            {
              allow: [
                'hooks',
                'lib',
                'utils',
                'config',
                'types',
                'assets',
                'constants',
              ].map((type) => ({ to: { element: { type } } })),
              from: { element: { type: 'components' } },
            },
            // hooks: lib and below
            {
              allow: ['lib', 'utils', 'config', 'types', 'constants'].map(
                (type) => ({ to: { element: { type } } }),
              ),
              from: { element: { type: 'hooks' } },
            },
            // lib + utils: config, types, constants
            {
              allow: ['config', 'types', 'constants'].map((type) => ({
                to: { element: { type } },
              })),
              from: [
                { element: { type: 'lib' } },
                { element: { type: 'utils' } },
              ],
            },
            // config: types only
            {
              allow: [{ to: { element: { type: 'types' } } }],
              from: { element: { type: 'config' } },
            },
            // constants: types only (leaf node, no internal imports otherwise)
            {
              allow: [{ to: { element: { type: 'types' } } }],
              from: { element: { type: 'constants' } },
            },
            // testing: unrestricted access (never imported by app code)
            {
              allow: ['app', 'pages', 'features', ...SHARED_LAYERS].map(
                (type) => ({ to: { element: { type } } }),
              ),
              from: { element: { type: 'testing' } },
            },
            // stories also take their data from the shared fixtures in testing
            {
              allow: { to: { element: { type: 'testing' } } },
              from: { file: { categories: 'story' } },
            },
          ],
        },
      ],
      'boundaries/no-unknown-dependencies': 'error',
    },
    settings: {
      'boundaries/elements': BOUNDARY_ELEMENTS,
      'boundaries/files': [{ category: 'story', pattern: '**/*.stories.tsx' }],
      // only classify files under src/** - anything else (workspace packages
      // in packages/**, node_modules) is treated as external and exempt.
      'boundaries/include': ['src/**'],
      'import/resolver': {
        typescript: {
          alwaysTryTypes: true,
          project: './tsconfig.json',
        },
      },
    },
  },
  {
    files: ['**/*.test.{ts,tsx}'],
    rules: {
      'boundaries/dependencies': 'off',
      'boundaries/no-unknown-dependencies': 'off',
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
    extends: [vitest.configs.recommended],
    files: ['**/*.test.{ts,tsx}'],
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
