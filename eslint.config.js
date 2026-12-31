import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import ts from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['.*/']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ts.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { project: './tsconfig.json', tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // A fake with no `await` stands in for a function that has one.
      '@typescript-eslint/require-await': 'off',
      // The interfaces for `deps` and props are written with methods, and none of them uses `this`.
      '@typescript-eslint/unbound-method': 'off',
    },
  },
  {
    files: ['src/lib/ui/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    // The other rules of this plugin are for the React Compiler, which Bookd does not use.
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' },
  },
  {
    files: ['**/*.{test,spec}.{ts,tsx}', '**/testing.{ts,tsx}', '**/testing/**', 'tests/**', 'e2e/**'],
    rules: {
      // Fakes, the answers of X and the `chrome` of another page have no type.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/prefer-promise-reject-errors': 'off',
      // Playwright reads the names of the fixtures from this pattern, so it is there with none too.
      'no-empty-pattern': 'off',
    },
  },
);
