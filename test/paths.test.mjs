import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('Trestle-MCP uses its own data directory and can reopen an existing Learning Map MCP directory', async () => {
    const home = await mkdtemp(join(tmpdir(), 'trestle-mcp-paths-'));
    const parent = process.platform === 'darwin' ? join(home, 'Library', 'Application Support') : home;
    const usesXdg = process.platform !== 'darwin' && process.platform !== 'win32';
    const legacy = join(parent, usesXdg ? 'learning-map-mcp' : 'Learning Map MCP');
    const current = join(parent, usesXdg ? 'trestle-mcp' : 'Trestle-MCP');
    const moduleUrl = new URL('../src/paths.mjs', import.meta.url).href;

    /** @param {string} [registered] @param {string} [legacyOverride] */
    function dataPath(registered = '', legacyOverride = '') {
        return execFileSync(
            process.execPath,
            [
                '--input-type=module',
                '--eval',
                `import { learningMapDirectory } from ${JSON.stringify(moduleUrl)};
console.log(learningMapDirectory());`,
            ],
            {
                env: {
                    ...process.env,
                    HOME: home,
                    LOCALAPPDATA: home,
                    XDG_DATA_HOME: home,
                    TRESTLE_MCP_DATA_DIR: registered,
                    LEARNING_MAP_DATA_DIR: legacyOverride,
                },
                encoding: 'utf8',
            },
        ).trim();
    }

    try {
        assert.equal(dataPath(), current);
        await mkdir(legacy, { recursive: true });
        assert.equal(dataPath(), legacy);
        await mkdir(current);
        assert.equal(dataPath(), current);
        assert.equal(dataPath('relative', join(home, 'configured map')), join(home, 'configured map'));
        assert.equal(dataPath(current, legacy), current);
    } finally {
        await rm(home, { recursive: true, force: true });
    }
});
