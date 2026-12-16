import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { z } from 'zod';
import manifest from '../package.json' with { type: 'json' };

test('generated client configuration discovers tools over stdio and opens the configured map', async (context) => {
    const directory = await mkdtemp(join(tmpdir(), 'trestle-config-'));
    context.after(() => rm(directory, { recursive: true, force: true }));
    const data = join(directory, 'shared map');
    const launcher = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));

    const output = execFileSync(process.execPath, [launcher, 'config'], {
        encoding: 'utf8',
        env: { ...process.env, TRESTLE_MCP_DATA_DIR: data },
    });

    let definition;

    try {
        definition = JSON.parse(output);
    } catch {
        assert.fail(`trestle-mcp config did not print valid JSON: ${output}`);
    }

    const config = z
        .object({
            mcpServers: z.object({
                'trestle-mcp': z.object({
                    type: z.literal('stdio'),
                    command: z.string(),
                    args: z.array(z.string()),
                    env: z.record(z.string(), z.string()),
                }),
            }),
        })
        .parse(definition).mcpServers['trestle-mcp'];

    assert.equal(config.command, process.execPath);
    assert.deepEqual(config.args, [launcher, 'serve']);
    assert.deepEqual(config.env, { TRESTLE_MCP_DATA_DIR: data });
    await assert.rejects(stat(data), { code: 'ENOENT' });

    const client = new Client({ name: 'portable-config-test', version: '1.0.0' });
    await client.connect(new StdioClientTransport({ ...config, cwd: directory }));

    try {
        const { tools } = await client.listTools();
        assert.deepEqual(tools.map(({ name }) => name).sort(), [
            'add_concept',
            'get_learning_context',
            'update_learning_score',
        ]);
        assert.equal(client.getServerVersion()?.version, manifest.version);
        assert.ok((await stat(join(data, 'map.sqlite'))).isFile());
    } finally {
        await client.close();
    }
});
