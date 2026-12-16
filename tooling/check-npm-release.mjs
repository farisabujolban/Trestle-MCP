import manifest from '../package.json' with { type: 'json' };

/**
 * Checks the public registry for this exact release. A 404 is the only response that permits a new publish.
 * @param {string} name @param {string} version
 * @param {(url: string, options: RequestInit) => Promise<Response>} request
 */
export async function versionExists(name, version, request = fetch) {
    const url = `https://registry.npmjs.org/${encodeURIComponent(name)}/${encodeURIComponent(version)}`;
    const response = await request(url, { signal: AbortSignal.timeout(15_000) });

    if (response.status === 404) return false;

    if (response.ok) return true;

    throw new Error(`npm returned HTTP ${response.status} while checking ${name}@${version}.`);
}

if (import.meta.main) {
    const exists = await versionExists(manifest.name, manifest.version);
    console.log(`publish=${!exists}`);
}
