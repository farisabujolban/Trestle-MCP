export default {
    '*': 'prettier --ignore-unknown --check',
    '*.{ts,tsx,js,jsx,mjs,cjs}': ['oxlint --deny-warnings', 'eslint --no-warn-ignored --max-warnings=0'],
};
