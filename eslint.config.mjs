import codeanchor from '@farisabujolban/eslint-plugin-codeanchor';
import tseslint from 'typescript-eslint';

// CodeAnchor exports a flat config validated by the lint fixture, but types it as unknown.
const codeanchorRecommended = /** @type {import('eslint').Linter.Config} */ (codeanchor.configs.recommended);

export default tseslint.config(
    {
        ignores: ['.pnpm-store/**', '.tools/**', '.husky/_/**', 'dist/**', 'coverage/**', 'tools/oxlint/anti-slop/**'],
    },
    codeanchorRecommended,
    {
        files: ['**/*.{ts,tsx,mts,cts}'],
        extends: [tseslint.configs.recommended],
        rules: {
            // TypeScript and Oxlint own these checks.
            '@typescript-eslint/no-unused-vars': 'off',
            '@typescript-eslint/no-explicit-any': 'off',
        },
    },
);
