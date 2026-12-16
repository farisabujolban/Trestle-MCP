import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { installAsset } from '../src/download.mjs';
import { registerWithRollback } from '../src/setup.mjs';

test('failed Codex verification restores a previous config or removes a newly created file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'learning-map-setup-'));
    const config = join(directory, 'config.toml');
    const old = '# comment\n[mcp_servers.learning-map]\nurl = "https://example.com/mcp"\nenabled = false\n';

    try {
        for (const existing of [false, true]) {
            if (existing) await writeFile(config, old);
            await assert.rejects(
                registerWithRollback(
                    config,
                    () => writeFile(config, '[mcp_servers.learning-map]\ncommand = "node"\n'),
                    async () => {
                        throw new Error('startup timed out');
                    },
                ),
                /verify Codex connection.*startup timed out/iu,
            );

            if (existing) assert.equal(await readFile(config, 'utf8'), old);
            else await assert.rejects(readFile(config), { code: 'ENOENT' });
        }
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});

test('model files are verified before installation and valid downloads are reused', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'learning-map-model-'));
    const file = join(directory, 'artifact');
    const sha256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';

    try {
        await assert.rejects(installAsset(file, 'data:text/plain,bad', sha256), /SHA-256/u);
        await assert.rejects(readFile(file), { code: 'ENOENT' });
        await installAsset(file, 'data:text/plain,abc', sha256);
        await installAsset(file, 'data:text/plain,bad', sha256);
        assert.equal(await readFile(file, 'utf8'), 'abc');
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});

test('a concurrent setup cannot replace the Codex entry while verification is in progress', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'learning-map-setup-'));
    const config = join(directory, 'config.toml');
    const phases = new EventEmitter();
    const entered = once(phases, 'verifying');
    const register = () => writeFile(config, 'new config');

    try {
        const first = registerWithRollback(config, register, async () => {
            const canFinish = once(phases, 'finish');
            phases.emit('verifying');
            await canFinish;
        });

        await entered;

        try {
            await assert.rejects(
                registerWithRollback(
                    config,
                    async () => assert.fail('unexpected registration'),
                    async () => {},
                ),
                /another setup/iu,
            );
        } finally {
            phases.emit('finish');
            await first;
        }

        await registerWithRollback(config, register, async () => {});
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});
