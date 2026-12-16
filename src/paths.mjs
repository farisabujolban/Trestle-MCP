import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

/** Returns a user-scoped data path independent of the calling project's working directory. */
export function learningMapDirectory() {
    // The registered path survives clients that pass only selected environment variables to subprocesses.
    const registered = process.env.LEARNING_MAP_DATA_DIR;

    if (registered && isAbsolute(registered)) return registered;
    const home = homedir();

    switch (process.platform) {
        case 'darwin':
            return join(home, 'Library', 'Application Support', 'Learning Map MCP');
        case 'win32': {
            const local = process.env.LOCALAPPDATA;

            return join(local && isAbsolute(local) ? local : join(home, 'AppData', 'Local'), 'Learning Map MCP');
        }

        default: {
            const xdg = process.env.XDG_DATA_HOME;

            return join(xdg && isAbsolute(xdg) ? xdg : join(home, '.local', 'share'), 'learning-map-mcp');
        }
    }
}

export function codexDirectory() {
    return resolve(process.env.CODEX_HOME || join(homedir(), '.codex'));
}
