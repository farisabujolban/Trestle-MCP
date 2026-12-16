import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

/** Resolves the data path without moving an existing map or model. */
export function learningMapDirectory() {
    // Prefer the Trestle-MCP override and accept the override passed by previous client registrations.
    for (const registered of [process.env.TRESTLE_MCP_DATA_DIR, process.env.LEARNING_MAP_DATA_DIR]) {
        if (registered && isAbsolute(registered)) return registered;
    }

    const home = homedir();

    switch (process.platform) {
        case 'darwin':
            return defaultDataDirectory(
                join(home, 'Library', 'Application Support'),
                'Trestle-MCP',
                'Learning Map MCP',
            );
        case 'win32': {
            const local = process.env.LOCALAPPDATA;
            const parent = local && isAbsolute(local) ? local : join(home, 'AppData', 'Local');

            return defaultDataDirectory(parent, 'Trestle-MCP', 'Learning Map MCP');
        }

        default: {
            const xdg = process.env.XDG_DATA_HOME;
            const parent = xdg && isAbsolute(xdg) ? xdg : join(home, '.local', 'share');

            return defaultDataDirectory(parent, 'trestle-mcp', 'learning-map-mcp');
        }
    }
}

/** @param {string} parent @param {string} currentName @param {string} legacyName */
function defaultDataDirectory(parent, currentName, legacyName) {
    const current = join(parent, currentName);
    const legacy = join(parent, legacyName);

    if (!existsSync(current) && statSync(legacy, { throwIfNoEntry: false })?.isDirectory()) return legacy;

    return current;
}

export function codexDirectory() {
    return resolve(process.env.CODEX_HOME || join(homedir(), '.codex'));
}
