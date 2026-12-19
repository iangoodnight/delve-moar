// @ts-check
import js from '@eslint/js';
import globals from 'globals';
import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import vitest from '@vitest/eslint-plugin';
import perfectionist from 'eslint-plugin-perfectionist';
import unicorn from 'eslint-plugin-unicorn';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

// Trimmed, node-flavored cousin of apps/web/eslint.config.js: same type-checked
// strictness and house rules, without the React/browser/boundaries layers the
// web app needs.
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
    files: ['**/*.ts'],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      ecmaVersion: 'latest',
      globals: globals.node,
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
    },
  },
  {
    files: ['**/*.ts'],
    extends: [perfectionist.configs['recommended-natural']],
    // natural order (item2 before item10), the preset's, for the rules set
    // below too
    settings: { perfectionist: { type: 'natural' } },
    rules: {
      // imports group by where they come from, types beside values: packages,
      // then parents, then siblings. side effects lead and keep their order
      'perfectionist/sort-imports': [
        'error',
        {
          groups: [
            'side-effect',
            [
              'type-builtin',
              'value-builtin',
              'type-external',
              'value-external',
            ],
            ['type-parent', 'value-parent'],
            ['type-sibling', 'value-sibling', 'type-index', 'value-index'],
            'ts-equals-import',
            'unknown',
          ],
        },
      ],
      // a union with null or undefined reads "a T, or nothing"
      'perfectionist/sort-union-types': [
        'error',
        { groups: ['unknown', 'nullish'] },
      ],
    },
  },
  {
    files: ['**/*.ts'],
    plugins: { unicorn },
    rules: {
      complexity: ['error', 15],
      'unicorn/numeric-separators-style': [
        'error',
        { number: { minimumDigits: 4 } },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSEnumDeclaration',
          message:
            'Avoid `enum`; use an `as const` object or string-literal union instead (no runtime emit, real literal types).',
        },
      ],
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
    files: ['**/*.test.ts'],
    extends: [vitest.configs.recommended],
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
