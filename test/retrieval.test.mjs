import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { z } from 'zod';
import { cases, concepts, conversationalConcepts, conversationalQueries } from './retrieval-cases.mjs';

/** Launches Trestle-MCP with an isolated home and optional registered path.
 * @param {string} home @param {string} cwd @param {string} [registeredDirectory]
 */
async function connect(home, cwd, registeredDirectory) {
    const client = new Client({ name: 'local-retrieval-test', version: '1.0.0' });
    await client.connect(
        new StdioClientTransport({
            command: process.execPath,
            args: [fileURLToPath(new URL('../src/cli.mjs', import.meta.url)), 'serve'],
            env: {
                HOME: home,
                LOCALAPPDATA: home,
                XDG_DATA_HOME: home,
                TRESTLE_MCP_DATA_DIR: registeredDirectory ?? '',
            },
            cwd,
            stderr: 'inherit',
        }),
    );

    return client;
}

const source = process.env.TRESTLE_MCP_TEST_MODEL;

/** @type {[string, [string, string][], [string, string | null, string?][]][]} */
const suites = [
    ['real CPU retrieval across fresh MCP clients and projects', concepts, cases],
    [
        'real CPU retrieval filters weak matches observed in fresh Codex conversations',
        conversationalConcepts,
        conversationalQueries,
    ],
];

for (const [description, savedConcepts, queries] of suites)
    test(description, { skip: !source }, async () => {
        assert.ok(source);
        const home = await mkdtemp(join(tmpdir(), 'trestle-mcp-e2e-'));

        try {
            const [projectA, projectB] = [join(home, 'project A'), join(home, 'project B')];

            const data =
                process.platform === 'darwin'
                    ? join(home, 'Library', 'Application Support', 'Trestle-MCP')
                    : join(home, process.platform === 'win32' ? 'Trestle-MCP' : 'trestle-mcp');

            await Promise.all([mkdir(projectA), mkdir(projectB), mkdir(join(data, 'models'), { recursive: true })]);
            await cp(source, join(data, 'models', 'multilingual-e5-small-761b726'), { recursive: true });
            const first = await connect(home, projectA);

            try {
                for (const [name, definition] of savedConcepts) {
                    const saved = await first.callTool({ name: 'add_concept', arguments: { name, definition } });
                    assert.equal(saved.isError, undefined, JSON.stringify(saved.content));
                }
            } finally {
                await first.close();
            }

            // Simulate a client filtering the shell environment while retaining registered variables.
            const second = await connect(projectB, projectB, data);

            try {
                for (const [query, expected, distractor] of queries) {
                    const result = await second.callTool({ name: 'get_learning_context', arguments: { query } });
                    assert.equal(result.isError, undefined, JSON.stringify(result.content));

                    const { matches } = z
                        .object({ matches: z.array(z.object({ name: z.string() })) })
                        .parse(result.structuredContent);

                    assert.ok(matches.length <= 3, query);

                    if (expected)
                        assert.ok(
                            matches.some((match) => match.name === expected),
                            query,
                        );
                    else assert.deepEqual(matches, [], query);

                    if (distractor) assert.ok(!matches.some((match) => match.name === distractor), query);
                }
            } finally {
                await second.close();
            }
        } finally {
            await rm(home, { recursive: true, force: true });
        }
    });
