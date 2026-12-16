import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { LearningMap } from '../src/learning-map.mjs';

const embeddings = new Map([
    ['Synchronized retries\nClients try again at the same time.', [4, 0]],
    ['Jitter\nA random delay spreads retries.', [3, 0.6]],
    ['Backoff\nWait longer before each retry.', [2, 0.5]],
    ['Queues\nBuffer work for later.', [1, 0.29]],
    ['Photosynthesis\nPlants use light to make sugars.', [-1, 0]],
    ['Why randomize retry delays?', [17, 0]],
    ['How does frost form?', [0, -1]],
]);

/** @param {string} text */
async function embed(text) {
    const vector = embeddings.get(text);
    assert.ok(vector, text);

    return Float32Array.from(vector);
}

test('confirmed concepts are searchable across connections, ranked by cosine, with internal links only', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'learning-map-'));
    const file = join(directory, 'map.sqlite');

    try {
        const first = new LearningMap(file, embed, 0.7);
        assert.deepEqual(await first.getContext('Why randomize retry delays?'), { matches: [], links: [] });
        const retries = await first.addConcept('Synchronized retries', 'Clients try again at the same time.');
        assert.equal(retries.proficiency, 0.5);
        const photosynthesis = await first.addConcept('Photosynthesis', 'Plants use light to make sugars.');

        const jitter = await first.addConcept('Jitter', 'A random delay spreads retries.', 0.9, [
            { targetId: photosynthesis.id, relationship: 'Both involve timing.' },
        ]);

        const backoff = await first.addConcept('Backoff', 'Wait longer before each retry.');
        await first.addConcept('Queues', 'Buffer work for later.');
        first.close();

        const second = new LearningMap(file, embed, 0.7);

        try {
            const link = { targetId: jitter.id, relationship: 'Jitter spreads synchronized retries.' };
            assert.deepEqual(await second.addConcept(retries.name, retries.definition, 0.1, [link, link]), retries);
            await second.addConcept(jitter.name, jitter.definition, 0.3, [{ ...link, targetId: retries.id }]);
            const result = await second.getContext('Why randomize retry delays?');
            assert.deepEqual(result.matches, [retries, jitter, backoff]);
            assert.equal(result.links.length, 1);
            assert.deepEqual(
                new Set([result.links[0].sourceId, result.links[0].targetId]),
                new Set([retries.id, jitter.id]),
            );
            assert.equal(result.links[0].relationship, link.relationship);
            assert.deepEqual(await second.getContext('How does frost form?'), { matches: [], links: [] });
        } finally {
            second.close();
        }
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});

test('validates scores and IDs, rolls back invalid writes and preserves the exact score', async () => {
    const map = new LearningMap(':memory:', embed, 0.7);

    try {
        await assert.rejects(
            map.addConcept('Jitter', 'A random delay spreads retries.', 0.5, [
                { targetId: 'missing-id', relationship: 'Example' },
            ]),
            /missing-id/u,
        );
        assert.deepEqual(await map.getContext('Why randomize retry delays?'), { matches: [], links: [] });

        const jitter = await map.addConcept('Jitter', 'A random delay spreads retries.');

        for (const value of [0, 1, 0.123456789012345]) {
            assert.equal(map.updateScore(jitter.id, value).proficiency, value);
        }

        for (const value of [NaN, Infinity, -Infinity, -0.01, 1.01]) {
            assert.throws(() => map.updateScore(jitter.id, value), /finite.*0.*1/u);
        }

        assert.throws(() => map.updateScore('missing-id', 0.5), /missing-id/u);
        assert.equal((await map.getContext('Why randomize retry delays?')).matches[0].proficiency, 0.123456789012345);
    } finally {
        map.close();
    }
});
