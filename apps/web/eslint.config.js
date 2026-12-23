import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import js from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import boundaries from 'eslint-plugin-boundaries';
import checkFile from 'eslint-plugin-check-file';
import functional from 'eslint-plugin-functional';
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

// is-immutable-type, which rates types for eslint-plugin-functional, keeps a
// rating for the rest of a run, so a declaration's rating could depend on what
// the run rated before it: a file linted alone and the same file in the whole
// app got different answers. the plugin skips that cache under test, so every
// run rates each declaration on its own, at no measured cost
process.env.NODE_ENV = 'test';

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

// names, for naming-convention: camelCase by default and PascalCase for types.
// a module-level const may also be UPPER_CASE, the shape of a named number, or
// PascalCase, as HttpStatus is, and a component or a parameter or variable that
// holds a function may be PascalCase. an object key or a type property may also
// be UPPER_CASE or snake_case, as a data format names its fields. a name that
// needs quotes keeps its spelling, and so do the names HTTP and react router
// fix: header names and a route module's keys
const NAMING_CONVENTION = [
  { format: ['camelCase'], selector: 'default' },
  { format: ['PascalCase'], selector: 'typeLike' },
  { format: ['camelCase', 'PascalCase'], selector: 'import' },
  { format: ['camelCase', 'PascalCase'], selector: 'function' },
  {
    format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
    modifiers: ['const', 'global'],
    selector: 'variable',
  },
  {
    format: ['camelCase', 'PascalCase'],
    selector: ['parameter', 'variable'],
    types: ['function'],
  },
  { format: ['camelCase'], leadingUnderscore: 'allow', selector: 'parameter' },
  {
    format: ['camelCase', 'snake_case', 'UPPER_CASE'],
    selector: ['objectLiteralProperty', 'typeProperty'],
  },
  {
    format: [],
    modifiers: ['requiresQuotes'],
    selector: ['objectLiteralMethod', 'objectLiteralProperty', 'typeProperty'],
  },
  {
    filter: {
      match: true,
      regex:
        '^(?:Accept|Component|Cookie|ErrorBoundary|ETag|Host|HydrateFallback)$',
    },
    format: [],
    selector: ['objectLiteralProperty', 'typeProperty'],
  },
];

// promises safe to leave unhandled, named once here rather than with a bare
// `void` at each call: tanstack query's refetches and prefetches, whose
// failures land in the query they fill, and react router's navigate, whose
// promise only says when the navigation settles
const SAFE_PROMISE_CALLS = [
  {
    from: 'package',
    name: [
      'fetchNextPage',
      'invalidateQueries',
      'prefetchInfiniteQuery',
      'prefetchQuery',
    ],
    package: '@tanstack/query-core',
  },
  { from: 'package', name: 'navigate', package: 'react-router' },
];

// every rule of eslint-plugin-react-hooks that is not deprecated, at error,
// read from the plugin, so a rule an update adds is on from that update
const REACT_HOOKS_RULES = Object.fromEntries(
  Object.entries(reactHooks.rules)
    .filter(([, rule]) => !rule.meta?.deprecated)
    .map(([name]) => [`react-hooks/${name}`, 'error']),
);

// types a parameter may take as they are, though they are not readonly all the
// way down: the platform's (an error's options, storage, search params), and
// what a library hands over or takes back (a react node, a query client, axios'
// config and response, toast options, the tree a remark plugin edits in place,
// the events sentry's hooks scrub in place)
const READONLY_ALLOWED = [
  // our own: the query options a use* hook passes on to tanstack, less the key
  // and the fetch. a bare name, as the alias is an Omit, which TypeScript
  // declares in its lib
  'QueryConfig',
  { from: 'lib', name: ['ErrorOptions', 'Storage', 'URLSearchParams'] },
  { from: 'package', name: ['ReactElement', 'ReactNode'], package: 'react' },
  { from: 'package', name: 'QueryClient', package: '@tanstack/query-core' },
  {
    from: 'package',
    name: [
      'AxiosError',
      'AxiosRequestConfig',
      'AxiosResponse',
      'InternalAxiosRequestConfig',
    ],
    package: 'axios',
  },
  { from: 'package', name: 'ExternalToast', package: 'sonner' },
  { from: 'package', name: ['Parent', 'Root'], package: 'mdast' },
  { from: 'package', name: 'Processor', package: 'unified' },
  {
    from: 'package',
    name: ['Breadcrumb', 'ErrorEvent'],
    package: '@sentry/core',
  },
];

// how is-immutable-type rates the types it cannot see into: its own defaults,
// which a list of overrides replaces (a Date, Map, Set, URL or URLSearchParams
// is mutable), and the live objects a library hands over or takes back, taken
// as readonly all the way down. an intersection (sonner's ExternalToast) is
// named bare, as an entry with a package never matches one
const IMMUTABILITY_OVERRIDES = [
  { to: 'Mutable', type: { from: 'lib', name: 'Date' } },
  { to: 'Mutable', type: { from: 'lib', name: 'Map' } },
  { to: 'Mutable', type: { from: 'lib', name: 'Set' } },
  { to: 'Mutable', type: { from: 'lib', name: 'URL' } },
  { to: 'Mutable', type: { from: 'lib', name: 'URLSearchParams' } },
  // a component, which a union alias or an optional member splits into the
  // class and the function component, printed with react's namespace
  {
    to: 'ReadonlyDeep',
    type: /^(?:React\.)?(?:ComponentClass|ComponentType|FunctionComponent)(?:<|$)/v,
  },
  { to: 'ReadonlyDeep', type: 'ExternalToast' },
  // our own: the query and mutation options a use* hook passes on to
  // tanstack, and the options a query factory hands it. a member's type
  // prints with its module path, and an Omit's alias reads as Pick, so a
  // pattern matches the name where it is printed
  {
    to: 'ReadonlyDeep',
    type: /^(?:import\("[^"]+"\)\.)?(?:(?:Infinite)?QueryOptionsOf|(?:Mutation|Query)Config)(?:<|$)/v,
  },
  {
    to: 'ReadonlyDeep',
    type: {
      from: 'package',
      name: 'UseFormReturn',
      package: 'react-hook-form',
    },
  },
];

// every rule of @vitest/eslint-plugin that is not deprecated, at error, read
// from the plugin, so a rule an update adds is on from that update. the tests
// block turns off by name the ones that do not fit, each with its reason
const VITEST_RULES = Object.fromEntries(
  Object.entries(vitest.rules)
    .filter(([, rule]) => !rule.meta?.deprecated)
    .map(([name]) => [`vitest/${name}`, 'error']),
);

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
  }, // TypeScript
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
      // a type is proven, by a guard, a typed variable, or a schema, rather
      // than claimed with a cast; `as const` claims nothing
      '@typescript-eslint/consistent-type-assertions': [
        'error',
        { assertionStyle: 'never' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { fixStyle: 'separate-type-imports', prefer: 'type-imports' },
      ],
      // an exported function says what it returns, so a change inside it that
      // changes what callers get fails where it is declared
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      // three parameters at most: a function that needs more takes an options
      // object, which counts as one
      '@typescript-eslint/max-params': ['error', { max: 3 }],
      '@typescript-eslint/naming-convention': ['error', ...NAMING_CONVENTION],
      // a value of unknown type may be an object that prints as [object Object]
      '@typescript-eslint/no-base-to-string': ['error', { checkUnknown: true }],
      // a `void` marks a promise as handled without saying why; the calls that
      // are safe to leave are named once instead
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: SAFE_PROMISE_CALLS, ignoreVoid: false },
      ],
      '@typescript-eslint/no-import-type-side-effects': 'error',
      // allow void-returning async functions in JSX event handler attributes
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
      '@typescript-eslint/no-shadow': [
        'error',
        { hoist: 'all', ignoreTypeValueShadow: false },
      ],
      // a type guard whose argument's type already settles the answer
      '@typescript-eslint/no-unnecessary-condition': [
        'error',
        { checkTypePredicates: true },
      ],
      // a name declared again in an inner scope, even one declared later in
      // the outer, or a type and a value of the same name, hides the other
      // a cast an override keeps is checked for what it widens
      '@typescript-eslint/no-unsafe-type-assertion': 'error',
      // a function that returns a promise is async, so it rejects rather than
      // throwing before it returns
      '@typescript-eslint/promise-function-async': 'error',
      // an awaited return keeps the awaiting function in the stack trace
      '@typescript-eslint/return-await': ['error', 'always'],
      // a callback typed to return nothing returns nothing, so a promise or a
      // value is never dropped where a void is expected
      '@typescript-eslint/strict-void-return': 'error',
    },
  },
  {
    // a function cannot change what its caller passed it: a parameter's type
    // is readonly all the way down, but for the types named in
    // READONLY_ALLOWED. an inferred type is left to what infers it. .tsx files
    // are left out: react's and radix's props types are mutable in nested
    // places no allow entry can name, so a component types its props
    // Readonly<Props>, readonly at the top
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/prefer-readonly-parameter-types': [
        'error',
        { allow: READONLY_ALLOWED, ignoreInferredTypes: true },
      ],
    },
  },
  {
    // a type declares its data immutable: every type and interface is
    // readonly all the way down, rated by is-immutable-type with the types in
    // IMMUTABILITY_OVERRIDES taken as given. a component's props are left out,
    // as react's and radix's props types are mutable deep inside, so a
    // component types them Readonly<Props> at the destructure site. props are
    // not held to ReadonlyShallow instead: is-immutable-type caches a type's
    // rating at the level it was checked for, so two levels fail types by the
    // order the files are linted in
    files: ['**/*.{ts,tsx}'],
    plugins: { functional },
    rules: {
      'functional/type-declaration-immutability': [
        'error',
        {
          ignoreIdentifierPattern: ['Props$'],
          rules: [
            {
              comparator: 'AtLeast',
              identifiers: ['.+'],
              immutability: 'ReadonlyDeep',
            },
          ],
        },
      ],
    },
    settings: { immutability: { overrides: IMMUTABILITY_OVERRIDES } },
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
      // with the compiler on, a stale dependency list or a component the
      // compiler has to skip is a bug, so every hooks rule fails the run
      ...REACT_HOOKS_RULES,
      // the checks the strict preset leaves off: a link's text says where it
      // goes, a control has a label, the page names its language, focusable
      // content is never hidden from assistive tech, and a native element
      // stands where it can for an aria role. the label check keeps the
      // preset's options
      'jsx-a11y/anchor-ambiguous-text': 'error',
      'jsx-a11y/control-has-associated-label': 'error',
      'jsx-a11y/lang': 'error',
      'jsx-a11y/no-aria-hidden-on-focusable': 'error',
      'jsx-a11y/prefer-tag-over-role': 'error',
      // an effect lists what it depends on, an empty list included, so one
      // that runs after every render says so
      'react-hooks/exhaustive-deps': [
        'error',
        { requireExplicitEffectDeps: true },
      ],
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
        // TypeScript reads an infinite query's options in order and types the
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
    // every rule unicorn has for JavaScript and TypeScript, so a new one
    // arrives with each upgrade. the next block names the ones that are off
    extends: [unicorn.configs.all],
    files: ['**/*.{js,ts,tsx}'],
    rules: {
      // a name in a comment is spelled as it is written (`URL`, `JavaScript`),
      // and one that means code goes in backticks, which the rule skips. `git`
      // keeps its case: in these comments it is the command
      'unicorn/comment-content': [
        'error',
        { replacements: { '\\bgit\\b': false } },
      ],
      // a ref that holds a boolean keeps a boolean's name (`hasSubmitted`), and
      // `try` names an action that reports whether it went through
      'unicorn/consistent-boolean-name': [
        'error',
        { prefixes: { try: true }, wrappers: { RefObject: 'current' } },
      ],
      // a work-in-progress marker names the issue that tracks it, as in
      // `TODO(#123)`: a bare one fails, so nothing left undone goes unrecorded
      'unicorn/expiring-todo-comments': [
        'error',
        {
          allowWarningComments: false,
          ignore: [/\b(?:fixme|todo|x{3})\(#\d+\)/iv],
        },
      ],
      // names our libraries give: react's props and ref, storybook's args, and
      // params, as react router's useParams and the URL API's URLSearchParams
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
      // a multiline JSX or object body reads well without a `return`
      'unicorn/consistent-arrow-return-style': 'off',
      // its order of class members contradicts perfectionist's sort-classes,
      // which this config runs, so a class with static, private, and public
      // members could pass only one
      'unicorn/consistent-class-member-order': 'off',
      // checks nothing without a naming pattern, and we have none
      'unicorn/id-match': 'off',
      // the usual form of a doc comment, which editors continue on enter
      'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
      // a feature's index.ts is its public entry (web-style-guide.md)
      'unicorn/no-barrel-files': 'off',
      // the cookie store API it asks for needs Safari 18.4 and Firefox 140,
      // newer than the browsers we build for, and the CSRF cookie is read here
      'unicorn/no-document-cookie': 'off',
      // `className` is react's name, and `newPassword` says what it holds
      'unicorn/no-keyword-prefix': 'off',
      // comments wrap by hand, at 80 columns
      'unicorn/no-manually-wrapped-comments': 'off',
      // react renders null for nothing, and the API sends it
      'unicorn/no-null': 'off',
      // `new URL(url).pathname` reads well without a variable in between
      'unicorn/no-unreadable-new-expression': 'off',
      // `using` needs Symbol.dispose, which not every browser has
      'unicorn/prefer-dispose': 'off',
      // these ask for APIs that TypeScript does not know under our `lib`,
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
    // the browsers we build for (Vite's default target: Chrome 111, Firefox
    // 114, Safari 16.4) cannot run the v flag, which needs Chrome 112,
    // Firefox 116, and Safari 17. tsconfig.app.json, which checks this code,
    // keeps es2023 for that reason, and TypeScript rejects v below es2024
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
      ...VITEST_RULES,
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
      // it caps the expect calls in one test, which makes as many as it needs
      'vitest/max-expects': 'off',
      // the commit hook runs ESLint with --fix, which would delete a .only and
      // commit the test as if it had never been focused: fail instead, as
      // no-disabled-tests does on a .skip
      'vitest/no-focused-tests': ['error', { fixable: false }],
      // the tests reset stubs, timers, and the page in beforeEach and
      // afterEach, which this bans; require-hook keeps setup inside a hook
      'vitest/no-hooks': 'off',
      // every test imports describe, it, expect, and vi from vitest, as
      // prefer-importing-vitest-globals asks; this asks the opposite
      'vitest/no-importing-vitest-globals': 'off',
      // each bans the matchers or vi methods it is given, and none is banned
      'vitest/no-restricted-matchers': 'off',
      'vitest/no-restricted-vi-methods': 'off',
      // layout only: a blank line around each group of expect calls. the
      // padding rules for hooks, describe blocks, and tests come back on after
      // eslint-config-prettier, below
      'vitest/padding-around-all': 'off',
      'vitest/padding-around-expect-groups': 'off',
      // it asks for toHaveBeenCalledOnce(), where prefer-called-times asks for
      // toHaveBeenCalledTimes(1)
      'vitest/prefer-called-once': 'off',
      // it asks for describe(useMonsterFilters, …) in place of
      // describe('useMonsterFilters', …), which reads the same
      'vitest/prefer-describe-function-title': 'off',
      // it asks each test to count its assertions; expect-expect already
      // fails a test that makes none
      'vitest/prefer-expect-assertions': 'off',
      // a describe title names the component or function under test as the
      // code spells it (MonsterCard)
      'vitest/prefer-lowercase-title': ['error', { ignore: ['describe'] }],
      // they ask for toBeFalsy() and toBeTruthy(), where
      // prefer-strict-boolean-matchers asks for toBe(false) and toBe(true),
      // which also fail on a value that is only falsy or truthy
      'vitest/prefer-to-be-falsy': 'off',
      'vitest/prefer-to-be-truthy': 'off',
      // every test takes vitest's default timeout, set once
      'vitest/require-test-timeout': 'off',
      // a file that tests one thing needs no describe around its tests
      'vitest/require-top-level-describe': 'off',
    },
  }, // STORIES
  storybook.configs['flat/recommended'],
  {
    files: ['**/*.stories.tsx'],
    rules: {
      // recommended only warns on these
      'storybook/hierarchy-separator': 'error',
      // a meta object is checked against its type with `satisfies`, and a
      // story is never written in the old storiesOf form
      'storybook/meta-satisfies-type': 'error',
      'storybook/no-redundant-story-name': 'error',
      'storybook/no-stories-of': 'error',
      'storybook/prefer-pascal-case': 'error',
    },
  }, // PRETTIER
  // prettier comes after every rule but the few below, which it would turn off
  prettier,
  {
    // eslint-config-prettier turns off every vitest padding rule. these six
    // ask only for a blank line between two statements, which prettier keeps
    // as it finds it, so they come back on after it
    files: ['**/*.test.{ts,tsx}'],
    rules: {
      'vitest/padding-around-after-all-blocks': 'error',
      'vitest/padding-around-after-each-blocks': 'error',
      'vitest/padding-around-before-all-blocks': 'error',
      'vitest/padding-around-before-each-blocks': 'error',
      'vitest/padding-around-describe-blocks': 'error',
      'vitest/padding-around-test-blocks': 'error',
    },
  },
);
