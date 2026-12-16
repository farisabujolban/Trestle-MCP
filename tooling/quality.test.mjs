import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/**
 * @param {string} tool
 * @param {string[]} args
 * @param {{cwd: string, input?: string}} options
 */
function run(tool, args, options) {
    const result = spawnSync(join(root, 'node_modules', '.bin', tool), args, { ...options, encoding: 'utf8' });
    assert.ifError(result.error);

    return { status: result.status, output: result.stdout + result.stderr };
}

test('Oxlint accepts a directly typed value and rejects chained assertions', (context) => {
    const fixture = mkdtempSync(join(tmpdir(), 'second-brain-lint-'));
    context.after(() => rmSync(fixture, { recursive: true, force: true }));
    const file = join(fixture, 'check.ts');
    const args = ['--config', join(root, '.oxlintrc.json'), '--deny-warnings', file];

    writeFileSync(file, 'export const count: number = 1;\n');
    const valid = run('oxlint', args, { cwd: root });
    assert.equal(valid.status, 0, valid.output);

    writeFileSync(file, 'export const count = String(1) as unknown as number;\n');
    const invalid = run('oxlint', args, { cwd: root });
    assert.equal(invalid.status, 1, invalid.output);
    assert.match(invalid.output, /no-chained-type-assertions/);
});

test('ESLint accepts an issue-linked TODO and flags a TODO without a reference', () => {
    const args = ['--stdin', '--stdin-filename', 'probe.mjs', '--max-warnings=0'];
    const valid = run('eslint', args, { cwd: root, input: '// TODO(#1) Add docs.\n' });
    assert.equal(valid.status, 0, valid.output);

    const invalid = run('eslint', args, { cwd: root, input: '// TODO Add docs.\n' });
    assert.equal(invalid.status, 1, invalid.output);
    assert.match(invalid.output, /codeanchor[/]todo-requires-issue/);
});

test('CodeAnchor checks workflow commands against the manifest', (context) => {
    const cwd = mkdtempSync(join(tmpdir(), 'second-brain-anchors-'));
    context.after(() => rmSync(cwd, { recursive: true, force: true }));
    mkdirSync(join(cwd, '.github', 'workflows'), { recursive: true });
    const workflow = join(cwd, '.github', 'workflows', 'quality.yml');
    writeFileSync(join(cwd, 'package.json'), JSON.stringify({ private: true, scripts: { check: 'node --version' } }));
    writeFileSync(workflow, 'jobs:\n  quality:\n    steps:\n      - run: pnpm run check\n');
    const valid = run('codeanchor', ['scan', '--repo'], { cwd });
    assert.equal(valid.status, 0, valid.output);

    writeFileSync(workflow, 'jobs:\n  quality:\n    steps:\n      - run: pnpm run missing\n');
    const invalid = run('codeanchor', ['scan', '--repo'], { cwd });
    assert.equal(invalid.status, 1, invalid.output);
    assert.match(invalid.output, /CA-CI001/);
});
