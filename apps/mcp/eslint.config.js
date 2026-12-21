// @ts-check

import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import js from '@eslint/js';
import vitest from '@vitest/eslint-plugin';
import prettier from 'eslint-config-prettier';
import perfectionist from 'eslint-plugin-perfectionist';
import unicorn from 'eslint-plugin-unicorn';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// Trimmed, node-flavored cousin of apps/web/eslint.config.js: same type-checked
// strictness and house rules, without the React/browser/boundaries layers the
// web app needs.
// unicorn rules our code still breaks. once a rule's findings are fixed, take
// it off this list to turn it on
const UNICORN_STILL_TO_FIX = [
  'consistent-boolean-name',
  'consistent-conditional-object-spread',
  'custom-error-definition',
  'name-replacements',
  'no-null',
  'no-top-level-assignment-in-function',
  'prefer-await',
  'prefer-smaller-scope',
  'prefer-top-level-await',
  'prefer-url-href',
  'try-complexity',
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
      '@typescript-eslint/no-import-type-side-effects': 'error',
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
      complexity: ['error', 15],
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
    // every rule unicorn has for javascript and typescript, so a new one
    // arrives with each upgrade. the next two blocks name the ones that are off
    extends: [unicorn.configs.all],
    files: ['**/*.{js,ts}'],
    rules: {
      // only names in mixed case, like `Github`: `url` and `api` stay lowercase
      'unicorn/comment-content': ['error', { checkUniformCase: false }],
      'unicorn/numeric-separators-style': [
        'error',
        { hexadecimal: { groupLength: 4 }, number: { minimumDigits: 4 } },
      ],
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
      // typescript does not know the apis these ask for under our `lib`, es2023
      'unicorn/prefer-error-is-error': 'off',
      'unicorn/prefer-iterator-concat': 'off',
      'unicorn/prefer-regexp-escape': 'off',
      'unicorn/prefer-temporal': 'off',
      'unicorn/prefer-uint8array-base64': 'off',
      'unicorn/prefer-uint8array-hex': 'off',
    },
  },
  {
    files: ['**/*.{js,ts}'],
    name: 'unicorn rules still to fix',
    rules: Object.fromEntries(
      UNICORN_STILL_TO_FIX.map((rule) => [`unicorn/${rule}`, 'off']),
    ),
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
