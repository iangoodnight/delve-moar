// @ts-check

import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import js from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import perfectionist from 'eslint-plugin-perfectionist';
import regexp from 'eslint-plugin-regexp';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Trimmed, node-flavored cousin of apps/web/eslint.config.js: same type-checked
// strictness and house rules, without the React/browser/boundaries layers the
// web app needs.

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
// PascalCase, as HttpStatus is. an object key or a type property may also be
// UPPER_CASE or snake_case, as a data format names its fields. a name that
// needs quotes keeps its spelling, and so do the HTTP header names
const NAMING_CONVENTION = [
  { format: ['camelCase'], selector: 'default' },
  { format: ['PascalCase'], selector: 'typeLike' },
  { format: ['camelCase', 'PascalCase'], selector: 'import' },
  {
    format: ['camelCase', 'PascalCase', 'UPPER_CASE'],
    modifiers: ['const', 'global'],
    selector: 'variable',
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
    filter: { match: true, regex: '^(?:Accept|Cookie|Host)$' },
    format: [],
    selector: ['objectLiteralProperty', 'typeProperty'],
  },
];

// promises safe to leave unhandled, named once here rather than with a bare
// `void` at each call: a request's server and transport close when its
// response does, and nothing is left to tell if either fails
const SAFE_PROMISE_CALLS = [
  { from: 'package', name: 'close', package: '@modelcontextprotocol/sdk' },
];

export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**'] },
  {
    // a disable directive or inline config that no longer changes anything
    // fails the run instead of lingering
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
      reportUnusedInlineConfigs: 'error',
    },
  },
  {
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    files: ['**/*.ts'],
    languageOptions: {
      ecmaVersion: 'latest',
      globals: globals.node,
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
      // a name declared again in an inner scope, even one declared later in
      // the outer, or a type and a value of the same name, hides the other
      '@typescript-eslint/no-shadow': [
        'error',
        { hoist: 'all', ignoreTypeValueShadow: false },
      ],
      // a type guard whose argument's type already settles the answer
      '@typescript-eslint/no-unnecessary-condition': [
        'error',
        { checkTypePredicates: true },
      ],
      // a function that returns a promise is async, so it rejects rather than
      // throwing before it returns
      '@typescript-eslint/promise-function-async': 'error',
      // an awaited return keeps the awaiting function in the stack trace
      '@typescript-eslint/return-await': ['error', 'always'],
    },
  },
  {
    extends: [perfectionist.configs['recommended-natural']],
    files: ['**/*.{js,ts}'],
    rules: {
      // what a file takes from a module is in one place: a module comes in
      // once, or once for its types and once for its values, re-exports
      // included
      'no-duplicate-imports': [
        'error',
        { allowSeparateTypeImports: true, includeExports: true },
      ],
      // the web app's import order: packages (node's built-ins among them),
      // then internal ones (@/, #), then parents, then siblings. side effects
      // lead and keep their order. a module's type import sits right before
      // its values, so the pair has one order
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
      // a union with null or undefined reads "a T, or nothing"
      'perfectionist/sort-union-types': [
        'error',
        { groups: ['unknown', 'nullish'] },
      ],
    },
    // natural order (item2 before item10), the preset's, for the rules set
    // below too
    settings: { perfectionist: { type: 'natural' } },
  },
  {
    files: ['**/*.ts'],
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
  },
  {
    // every rule unicorn has for JavaScript and TypeScript, so a new one
    // arrives with each upgrade. the next block names the ones that are off
    extends: [unicorn.configs.all],
    files: ['**/*.{js,ts}'],
    rules: {
      // a name in a comment is spelled as it is written (`URL`, `JavaScript`),
      // and one that means code goes in backticks, which the rule skips. `git`
      // keeps its case: in these comments it is the command
      'unicorn/comment-content': [
        'error',
        { replacements: { '\\bgit\\b': false } },
      ],
      // `try` names an action that reports whether it went through
      'unicorn/consistent-boolean-name': ['error', { prefixes: { try: true } }],
      // a work-in-progress marker names the issue that tracks it, as in
      // `TODO(#123)`: a bare one fails, so nothing left undone goes unrecorded
      'unicorn/expiring-todo-comments': [
        'error',
        {
          allowWarningComments: false,
          ignore: [/\b(?:fixme|todo|x{3})\(#\d+\)/iv],
        },
      ],
      // the MCP SDK hands a tool its input as args, and the API's list routes
      // take params, as the URL API's URLSearchParams has them
      'unicorn/name-replacements': [
        'error',
        { replacements: { args: false, params: false } },
      ],
      // json.stringify and other library calls take null as an argument
      'unicorn/no-null': ['error', { checkArguments: false }],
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
    files: ['**/*.{js,ts}'],
    name: 'unicorn rules we leave off',
    rules: {
      // a multiline object body reads well without a `return`
      'unicorn/consistent-arrow-return-style': 'off',
      // its order of class members contradicts perfectionist's sort-classes,
      // which this config runs, so a class with static, private, and public
      // members could pass only one
      'unicorn/consistent-class-member-order': 'off',
      // checks nothing without a naming pattern, and we have none
      'unicorn/id-match': 'off',
      // the usual form of a doc comment, which editors continue on enter
      'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
      // `newUrl` beside `url` says what it holds
      'unicorn/no-keyword-prefix': 'off',
      // comments wrap by hand, at 80 columns
      'unicorn/no-manually-wrapped-comments': 'off',
      // `new URL(url).pathname` reads well without a variable in between
      'unicorn/no-unreadable-new-expression': 'off',
      // TypeScript does not know the APIs these ask for under our `lib`, es2023
      'unicorn/prefer-error-is-error': 'off',
      'unicorn/prefer-iterator-concat': 'off',
      'unicorn/prefer-regexp-escape': 'off',
      'unicorn/prefer-temporal': 'off',
      'unicorn/prefer-uint8array-base64': 'off',
      'unicorn/prefer-uint8array-hex': 'off',
    },
  },
  {
    // every rule eslint-plugin-regexp has, so a new one arrives with each
    // upgrade
    extends: [regexp.configs['flat/all']],
    files: ['**/*.{js,ts}'],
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
  comments.recommended,
  {
    rules: {
      // a disable says why: `// eslint-disable-next-line <rule> -- <reason>`
      '@eslint-community/eslint-comments/require-description': 'error',
    },
  },
  {
    extends: [vitest.configs.recommended],
    files: ['**/*.test.ts'],
    rules: {
      'vitest/consistent-test-it': [
        'error',
        { fn: 'it', withinDescribe: 'it' },
      ],
      // no expectTypeOf here: the build excludes test files, so nothing would
      // type-check a type-level assertion
      'vitest/expect-expect': 'error',
      // recommended only warns on a skipped test
      'vitest/no-disabled-tests': 'error',
      'vitest/no-focused-tests': 'error',
    },
  },
  // prettier must be last
  prettier,
);
