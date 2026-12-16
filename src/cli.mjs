#!/usr/bin/env node
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { checkCodex, registerCodex, verifyCodex } from './codex.mjs';
import { LearningMap } from './learning-map.mjs';
import { modelId, openModel, prepareModel } from './model.mjs';
import { codexDirectory, learningMapDirectory } from './paths.mjs';
import { createServer, toolNames } from './server.mjs';
import { registerWithRollback } from './setup.mjs';

// Calibrated for this exact E5 artifact and its query/passage prefixes.
const relevanceCutoff = 0.79;
const data = learningMapDirectory();
const model = join(data, 'models', 'multilingual-e5-small-761b726');
const help = 'Usage: trestle-mcp setup [--model-only | --codex] | config | serve';
const launcher = fileURLToPath(import.meta.url);

const onboardingPrompt =
    'Help me start my learning map. Ask what I already understand about a topic I am working on. Propose short concepts in my own words and any meaningful links to my saved concepts. Show me the proposed concepts and links together for my confirmation before saving anything. When I ask about an unfamiliar idea, use the Trestle-MCP get_learning_context tool to see whether a saved concept can help explain it.';

/** Prints a local stdio configuration without installing the model or modifying client settings. */
function printConfig() {
    const config = {
        mcpServers: {
            'trestle-mcp': {
                type: 'stdio',
                command: process.execPath,
                args: [launcher, 'serve'],
                env: { TRESTLE_MCP_DATA_DIR: data },
            },
        },
    };

    console.log(JSON.stringify(config, null, 2));
}

/** @param {string} name @param {() => Promise<void>} work */
async function step(name, work) {
    try {
        await work();
    } catch (error) {
        throw new Error(`${name}: ${error instanceof Error ? error.message : error}`, { cause: error });
    }
}

/** Prepares the model for a local MCP client. Automatic registration is available for Codex. @param {boolean} modelOnly */
async function setup(modelOnly) {
    await mkdir(data, { recursive: true, mode: 0o700 });

    if (!modelOnly) await step('Check Codex CLI', () => checkCodex(data));
    console.log('Installing or reusing the verified local embedding model.');
    await step('Install and verify the local embedding model', () => prepareModel(model));

    if (modelOnly) {
        console.log('Local model verified. Run trestle-mcp config to get the settings for your MCP client.');
        console.log('After connecting the server, start a fresh conversation and send this prompt:\n');
        console.log(onboardingPrompt);

        return;
    }

    const codexHome = codexDirectory();
    await step('Prepare Codex configuration directory', async () => {
        await mkdir(codexHome, { recursive: true, mode: 0o700 });
    });
    await registerWithRollback(
        join(codexHome, 'config.toml'),
        () => step('Register Trestle-MCP with Codex', () => registerCodex(data, launcher)),
        () => verifyCodex(data, toolNames),
    );
    console.log('Codex discovered all three Trestle-MCP tools. Start a fresh conversation and send this prompt:\n');
    console.log(onboardingPrompt);
}

async function serve() {
    await mkdir(data, { recursive: true, mode: 0o700 });
    /** @type {ReturnType<typeof openModel> | undefined} */
    let localModel;

    const map = new LearningMap(
        join(data, 'map.sqlite'),
        async (text, kind) => {
            localModel ??= openModel(model).catch((error) => {
                localModel = undefined;
                throw new Error(
                    'Could not open the local model. Run trestle-mcp setup --model-only to verify and repair it.',
                    { cause: error },
                );
            });

            return (await localModel).embed(text, kind);
        },
        relevanceCutoff,
        modelId,
    );

    const server = createServer(map);
    await server.connect(new StdioServerTransport());
    server.server.onclose = () => {
        map.close();
        void localModel?.then((value) => value.close()).catch((error) => console.error(error));
    };
}

const [command, ...rest] = process.argv.slice(2);
const setupOption = rest[0] ?? '--codex';

try {
    if (command === 'setup' && rest.length <= 1 && ['--codex', '--model-only'].includes(setupOption)) {
        await setup(setupOption === '--model-only');
    } else if (rest.length === 0 && command === 'config') {
        printConfig();
    } else if (rest.length === 0 && command === 'serve') await serve();
    else {
        console.log(help);
        process.exitCode = command === '--help' || command === '-h' ? 0 : 1;
    }
} catch (error) {
    console.error(error instanceof Error ? error.message : error);

    if (command === 'setup') {
        console.error(`You can retry with trestle-mcp setup ${setupOption}.`);
    }

    process.exitCode = 1;
}
