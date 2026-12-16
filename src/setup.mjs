import { randomUUID } from 'node:crypto';
import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';

/** @param {string} file */
async function snapshot(file) {
    try {
        return { contents: await readFile(file), mode: (await stat(file)).mode & 0o777 };
    } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
        throw error;
    }
}

/** @param {string} file @param {Awaited<ReturnType<typeof snapshot>>} previous */
async function restore(file, previous) {
    if (!previous) {
        await rm(file, { force: true });

        return;
    }

    const temporary = `${file}.${randomUUID()}.tmp`;

    try {
        await writeFile(temporary, previous.contents, { flag: 'wx', mode: previous.mode });
        await rename(temporary, file);
    } finally {
        await rm(temporary, { force: true });
    }
}

/**
 * Roll back the Codex config if its new entry fails the live MCP check.
 * Preserve unrelated config and avoid overwriting edits observed during verification.
 * @param {string} config @param {() => Promise<void>} register @param {() => Promise<void>} verify
 */
export async function registerWithRollback(config, register, verify) {
    // SQLite releases this lock if setup exits unexpectedly. The lock file contains no map or configuration data.
    const lock = new DatabaseSync(`${config}.learning-map.lock`);

    try {
        lock.exec('BEGIN IMMEDIATE');
        await replaceAndVerify(config, register, verify);
    } catch (error) {
        if (error instanceof Error && 'errcode' in error && error.errcode === 5) {
            throw new Error('Another setup is registering learning-map with Codex.', { cause: error });
        }

        throw error;
    } finally {
        lock.close();
    }
}

/** @param {string} config @param {() => Promise<void>} register @param {() => Promise<void>} verify */
async function replaceAndVerify(config, register, verify) {
    const previous = await snapshot(config);
    await register();
    const registered = await snapshot(config);

    try {
        await verify();
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        try {
            const current = await snapshot(config);

            if (!current?.contents.equals(registered?.contents ?? Buffer.alloc(0))) {
                throw new Error('Codex config changed during verification. Its current contents were preserved.', {
                    cause: error,
                });
            }

            await restore(config, previous);
        } catch (rollbackError) {
            const detail = rollbackError instanceof Error ? rollbackError.message : String(rollbackError);
            throw new Error(`Could not verify Codex connection: ${message} Rollback failed: ${detail}`, {
                cause: rollbackError,
            });
        }

        throw new Error(`Could not verify Codex connection: ${message} Codex configuration was restored.`, {
            cause: error,
        });
    }
}
