import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

/** @typedef {{ id: string, name: string, definition: string, proficiency: number }} Concept */
/** @typedef {{ targetId: string, relationship: string }} ConfirmedLink */
/** @typedef {ConfirmedLink & { sourceId: string }} Link */
/** @typedef {(text: string, kind: 'query' | 'passage') => Promise<Float32Array>} Embed */

// Drop weak secondary matches even if E5 assigns them a passing absolute cosine.
const maxGapFromBest = 0.04;

export class MapInputError extends Error {}

/** @param {number} value */
function validateProficiency(value) {
    if (!Number.isFinite(value) || value < 0 || value > 1) {
        throw new MapInputError('Proficiency must be a finite number from 0 to 1.');
    }
}

/** @param {Float32Array} vector */
function serialize(vector) {
    const bytes = Buffer.alloc(vector.length * 4);

    for (const [index, value] of vector.entries()) {
        bytes.writeFloatLE(value, index * 4);
    }

    return bytes;
}

/** @param {Uint8Array} stored @param {Float32Array} query @param {number} queryNorm */
function cosine(stored, query, queryNorm) {
    if (stored.byteLength !== query.byteLength) {
        throw new Error('A stored embedding has the wrong dimensions.');
    }

    const bytes = Buffer.from(stored.buffer, stored.byteOffset, stored.byteLength);
    let norm = 0;
    let dot = 0;

    for (const [index, value] of query.entries()) {
        const component = bytes.readFloatLE(index * 4);
        norm += component * component;
        dot += value * component;
    }

    return dot / (queryNorm * Math.sqrt(norm));
}

/** Owns one SQLite connection. Calls may overlap across MCP clients and processes. */
export class LearningMap {
    /** @param {string} file @param {Embed} embed @param {number} cutoff @param {string} [modelId] */
    constructor(file, embed, cutoff, modelId = 'test') {
        this.embed = embed;
        this.cutoff = cutoff;
        this.db = new DatabaseSync(file);

        try {
            this.db.exec(`
                PRAGMA busy_timeout = 5000;
                CREATE TABLE IF NOT EXISTS metadata (model_id TEXT PRIMARY KEY) STRICT;
                CREATE TABLE IF NOT EXISTS concepts (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    definition TEXT NOT NULL,
                    proficiency REAL NOT NULL CHECK (proficiency BETWEEN 0 AND 1),
                    embedding BLOB NOT NULL,
                    UNIQUE (name, definition)
                ) STRICT;
                CREATE TABLE IF NOT EXISTS links (
                    sourceId TEXT NOT NULL REFERENCES concepts(id),
                    targetId TEXT NOT NULL REFERENCES concepts(id),
                    relationship TEXT NOT NULL,
                    PRIMARY KEY (sourceId, targetId, relationship),
                    CHECK (sourceId < targetId)
                ) STRICT;
            `);
            this.db.prepare('INSERT INTO metadata SELECT ? WHERE NOT EXISTS (SELECT 1 FROM metadata)').run(modelId);

            if (!this.db.prepare('SELECT model_id FROM metadata WHERE model_id = ?').get(modelId)) {
                throw new Error(
                    'The map uses a different embedding model. Its embeddings must be migrated before use.',
                );
            }
        } catch (error) {
            this.db.close();
            throw error;
        }
    }

    close() {
        this.db.close();
    }

    /** Exact cosine scan over all saved vectors. Proficiency never changes ranking. @param {string} query */
    async getContext(query) {
        if (!this.db.prepare('SELECT 1 FROM concepts LIMIT 1').get()) {
            return { matches: [], links: [] };
        }

        const vector = await this.embed(query, 'query');
        const norm = Math.hypot(...vector);
        const scan = this.db.prepare('SELECT id, name, definition, proficiency, embedding FROM concepts');
        /** @type {{ concept: Concept, similarity: number }[]} */
        const ranked = [];
        // SQLite's STRICT schema guarantees the selected column types.
        const rows = /** @type {Iterable<Concept & { embedding: Uint8Array }>} */ (scan.iterate());

        for (const { embedding, ...concept } of rows) {
            const similarity = cosine(embedding, vector, norm);

            if (similarity >= this.cutoff) {
                ranked.push({ concept, similarity });
            }
        }

        ranked.sort(
            (left, right) =>
                right.similarity - left.similarity || left.concept.id.localeCompare(right.concept.id, 'en'),
        );
        const best = ranked[0]?.similarity ?? this.cutoff;
        /** @type {Concept[]} */
        const matches = [];

        for (const { concept, similarity } of ranked.slice(0, 3)) {
            if (best - similarity > maxGapFromBest) break;
            matches.push(concept);
        }

        return { matches, links: this.getLinks(matches.map(({ id }) => id)) };
    }

    /** @private @param {string[]} ids */
    getLinks(ids) {
        if (ids.length < 2) return [];
        const slots = ids.map(() => '?').join(',');

        // The placeholders are generated here and all IDs are bound separately. The STRICT schema guarantees result types.
        return /** @type {Link[]} */ (
            this.db
                .prepare(
                    `
            SELECT sourceId, targetId, relationship FROM links
            WHERE sourceId IN (${slots}) AND targetId IN (${slots})
            ORDER BY sourceId, targetId, relationship
        `,
                )
                .all(...ids, ...ids)
        );
    }

    /**
     * Commit the confirmed concept and all its links together. A repeated write retains the original ID and score.
     * @param {string} name @param {string} definition @param {number} [proficiency] @param {ConfirmedLink[]} [links]
     */
    async addConcept(name, definition, proficiency = 0.5, links = []) {
        validateProficiency(proficiency);

        const lookup = this.db.prepare(
            'SELECT id, name, definition, proficiency FROM concepts WHERE name = ? AND definition = ?',
        );

        const vector = lookup.get(name, definition) ? null : await this.embed(`${name}\n${definition}`, 'passage');
        this.db.exec('BEGIN IMMEDIATE');

        try {
            if (vector) {
                this.db
                    .prepare(
                        `
                    INSERT INTO concepts (id, name, definition, proficiency, embedding)
                    VALUES (?, ?, ?, ?, ?) ON CONFLICT (name, definition) DO NOTHING
                `,
                    )
                    .run(randomUUID(), name, definition, proficiency, serialize(vector));
            }

            // The row existed before inference or was committed by this or a concurrent writer. Concepts are never deleted.
            const concept = /** @type {Concept} */ (lookup.get(name, definition));
            this.addLinks(concept.id, links);
            this.db.exec('COMMIT');

            return { ...concept };
        } catch (error) {
            this.db.exec('ROLLBACK');
            throw error;
        }
    }

    /** @private @param {string} conceptId @param {ConfirmedLink[]} links */
    addLinks(conceptId, links) {
        const exists = this.db.prepare('SELECT 1 FROM concepts WHERE id = ?');
        const insert = this.db.prepare('INSERT INTO links VALUES (?, ?, ?) ON CONFLICT DO NOTHING');

        for (const { targetId, relationship } of links) {
            if (!exists.get(targetId)) throw new MapInputError(`Unknown link target ID: ${JSON.stringify(targetId)}.`);

            if (targetId === conceptId) throw new MapInputError(`A concept cannot link to itself: ${targetId}.`);
            // Relationships are undirected. Ordering endpoints deduplicates replays from either endpoint.
            const [source, target] = [conceptId, targetId].sort();
            insert.run(source, target, relationship);
        }
    }

    /** Saves the supplied numeric value directly. @param {string} id @param {number} proficiency */
    updateScore(id, proficiency) {
        validateProficiency(proficiency);

        // The selected columns have the fixed types declared by the STRICT schema.
        const concept = /** @type {Concept | undefined} */ (
            this.db
                .prepare(
                    `
            UPDATE concepts SET proficiency = ? WHERE id = ? RETURNING id, name, definition, proficiency
        `,
                )
                .get(proficiency, id)
        );

        if (!concept) throw new MapInputError(`Unknown concept ID: ${JSON.stringify(id)}.`);

        return { ...concept };
    }
}
