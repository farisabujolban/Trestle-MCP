import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { z } from 'zod';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { LearningMap } from '../src/learning-map.mjs';
import { createServer } from '../src/server.mjs';

test('MCP discovery, schemas, writes, and recoverable input errors', async () => {
    const record = z.object({ id: z.string(), proficiency: z.number() });
    const map = new LearningMap(':memory:', async () => Float32Array.of(1), 0.79);
    const server = createServer(map);
    const client = new Client({ name: 'mcp-contract-test', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    try {
        assert.equal(client.getServerVersion()?.name, 'trestle-mcp');
        const { tools } = await client.listTools();
        assert.deepEqual(tools.map((tool) => tool.name).sort(), [
            'add_concept',
            'get_learning_context',
            'update_learning_score',
        ]);
        const lookup = tools.find((tool) => tool.name === 'get_learning_context');
        assert.deepEqual(lookup?.inputSchema.required, ['query']);
        assert.deepEqual(Object.keys(lookup?.inputSchema.properties ?? {}), ['query']);
        assert.match(lookup?.description ?? '', /any subject/u);

        const empty = await client.callTool({ name: 'get_learning_context', arguments: { query: 'Counterpoint' } });
        assert.deepEqual(empty.structuredContent, { matches: [], links: [] });

        const invalid = await client.callTool({
            name: 'add_concept',
            arguments: {
                name: 'Counterpoint',
                definition: 'Independent melodies sounding together.',
                links: [{ targetId: 'missing-123', relationship: 'Related music concept.' }],
            },
        });

        assert.equal(invalid.isError, true);
        assert.match(JSON.stringify(invalid.content), /missing-123/u);

        const added = await client.callTool({
            name: 'add_concept',
            arguments: { name: 'Counterpoint', definition: 'Independent melodies sounding together.' },
        });

        const { id, proficiency } = record.parse(added.structuredContent);
        assert.equal(proficiency, 0.5);

        const updated = await client.callTool({
            name: 'update_learning_score',
            arguments: { conceptId: id, proficiency: 0.7123456789 },
        });

        assert.equal(record.parse(updated.structuredContent).proficiency, 0.7123456789);
        const match = await client.callTool({ name: 'get_learning_context', arguments: { query: 'Counterpoint' } });
        assert.deepEqual(match.structuredContent, { matches: [updated.structuredContent], links: [] });
    } finally {
        await client.close();
        await server.close();
        map.close();
    }
});
