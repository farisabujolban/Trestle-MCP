import { createInterface } from 'node:readline';
import spawn from 'cross-spawn';
import { z } from 'zod';
import manifest from '../package.json' with { type: 'json' };
import { codexDirectory } from './paths.mjs';

const serverName = manifest.name;

const response = z.object({
    id: z.number(),
    result: z.json().optional(),
    error: z.object({ message: z.string() }).optional(),
});

const statusList = z.object({
    data: z.array(z.object({ name: z.string(), tools: z.record(z.string(), z.json()) })),
    nextCursor: z.string().nullish(),
});

/** @param {string[]} args @param {string} cwd */
function runCodex(args, cwd) {
    const ran = spawn.sync('codex', args, {
        cwd,
        env: { ...process.env, CODEX_HOME: codexDirectory() },
        encoding: 'utf8',
        timeout: 30_000,
        windowsHide: true,
    });

    if (ran.error) throw ran.error;

    if (ran.status !== 0) throw new Error(ran.stderr.trim() || `Codex exited with code ${ran.status}.`);
}

/** @param {string} cwd */
export async function checkCodex(cwd) {
    runCodex(['--version'], cwd);
}

/** Adds or updates the user-level trestle-mcp Codex entry. @param {string} cwd @param {string} launcher */
export async function registerCodex(cwd, launcher) {
    runCodex(
        ['mcp', 'add', serverName, '--env', `TRESTLE_MCP_DATA_DIR=${cwd}`, '--', process.execPath, launcher, 'serve'],
        cwd,
    );
}

/**
 * Ask a fresh local Codex App Server process to discover the registered MCP tools.
 * This verifies the handshake and tools/list without signing in or starting a model turn.
 * @param {string} cwd @param {string[]} tools
 */
export async function verifyCodex(cwd, tools) {
    // All three streams are pipes because the app server uses newline-delimited JSON over stdio.
    const child = /** @type {import('node:child_process').ChildProcessWithoutNullStreams} */ (
        spawn('codex', ['app-server'], {
            cwd,
            env: { ...process.env, CODEX_HOME: codexDirectory() },
            stdio: 'pipe',
            windowsHide: true,
        })
    );

    const lines = createInterface({ input: child.stdout });
    let diagnostic = '';
    let timedOut = false;
    child.stderr.setEncoding('utf8').on('data', (data) => {
        diagnostic = (diagnostic + data).slice(-2000);
    });
    child.on('error', (error) => {
        diagnostic = error.message;
        lines.close();
    });
    child.stdin.on('error', (error) => {
        diagnostic = error.message;
        lines.close();
    });

    const timer = setTimeout(() => {
        timedOut = true;
        lines.close();
    }, 60_000);

    try {
        await discoverTools(lines, child.stdin, tools);
    } catch (error) {
        if (timedOut) throw new Error('Codex MCP verification timed out.', { cause: error });

        if (diagnostic)
            throw new Error(`${error instanceof Error ? error.message : error} ${diagnostic.trim()}`, { cause: error });
        throw error;
    } finally {
        clearTimeout(timer);
        child.stdin.end();
        lines.close();
        // The app server normally exits on stdin EOF. Do not wait indefinitely for a stuck child.
        const cleanup = setTimeout(() => child.kill(), 1000);
        cleanup.unref();
        child.once('close', () => clearTimeout(cleanup));
    }
}

/** @param {ReturnType<typeof createInterface>} lines @param {import('node:stream').Writable} stdin @param {string[]} tools */
async function discoverTools(lines, stdin, tools) {
    /** Sends a newline-delimited request from the installed version of Trestle-MCP. @param {object} message */
    const send = (message) => stdin.write(`${JSON.stringify(message)}\n`);
    send({
        id: 1,
        method: 'initialize',
        params: { clientInfo: { name: 'trestle-mcp-setup', version: manifest.version } },
    });
    let nextId = 1;

    for await (const line of lines) {
        const parsed = decodeMessage(line);

        if (!parsed.success || parsed.data.id !== nextId) continue;
        const { error, result } = parsed.data;

        if (error) throw new Error(error.message);

        if (nextId === 1) {
            send({ method: 'initialized' });
            send({ id: ++nextId, method: 'mcpServerStatus/list', params: { detail: 'toolsAndAuthOnly' } });
            continue;
        }

        const { data, nextCursor } = statusList.parse(result);
        const server = data.find((status) => status.name === serverName);

        if (server && tools.every((name) => Object.hasOwn(server.tools, name))) return;

        if (server || !nextCursor) break;
        send({
            id: ++nextId,
            method: 'mcpServerStatus/list',
            params: { detail: 'toolsAndAuthOnly', cursor: nextCursor },
        });
    }

    throw new Error('Codex did not discover all three Trestle-MCP tools.');
}

/** @param {string} line */
function decodeMessage(line) {
    try {
        return response.safeParse(JSON.parse(line));
    } catch (error) {
        throw new Error('Codex app-server wrote an invalid JSON message.', { cause: error });
    }
}
