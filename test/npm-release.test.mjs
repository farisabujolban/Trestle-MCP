import assert from 'node:assert/strict';
import { test } from 'node:test';
import { versionExists } from '../tooling/check-npm-release.mjs';

test('npm release checks the exact package version', async () => {
    const published = await versionExists('trestle-mcp', '0.1.0', async (url) => {
        assert.equal(url, 'https://registry.npmjs.org/trestle-mcp/0.1.0');

        return new Response(null, { status: 200 });
    });

    assert.equal(published, true);

    const candidate = await versionExists('trestle-mcp', '0.2.0', async () => new Response(null, { status: 404 }));
    assert.equal(candidate, false);
});

test('npm release stops on registry errors other than a missing version', async () => {
    for (const status of [401, 429, 503]) {
        await assert.rejects(
            versionExists('trestle-mcp', '0.2.0', async () => new Response(null, { status })),
            new RegExp(String(status), 'u'),
        );
    }
});
