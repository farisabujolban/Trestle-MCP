import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pipeline } from 'node:stream/promises';

/** @param {string} file */
async function digest(file) {
    try {
        const hash = createHash('sha256');

        for await (const chunk of createReadStream(file)) {
            hash.update(chunk);
        }

        return hash.digest('hex');
    } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
        throw error;
    }
}

/** Reuse verified files. Downloads are staged next to the destination and published only after verification.
 * @param {string} file @param {string} url @param {string} sha256 */
export async function installAsset(file, url, sha256) {
    if ((await digest(file)) === sha256) return;
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    const temporary = `${file}.${randomUUID()}.partial`;

    try {
        const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });

        if (!response.ok || !response.body) {
            throw new Error(`Download failed for ${url} (HTTP ${response.status}).`);
        }

        await pipeline(response.body, createWriteStream(temporary, { flags: 'wx', mode: 0o600 }));

        if ((await digest(temporary)) !== sha256) {
            throw new Error(`SHA-256 verification failed for ${url}.`);
        }

        await rename(temporary, file);
    } finally {
        await rm(temporary, { force: true });
    }
}
