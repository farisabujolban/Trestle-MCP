import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import manifest from '../package.json' with { type: 'json' };
import { MapInputError } from './learning-map.mjs';

const queryTool = 'get_learning_context';
const addTool = 'add_concept';
const updateTool = 'update_learning_score';
export const toolNames = [queryTool, addTool, updateTool];
const proficiency = z.number().min(0).max(1);
const id = z.string().min(1);
const text = z.string().refine((value) => value.trim().length > 0, 'Enter non-blank text.');
const concept = z.object({ id, name: text, definition: text, proficiency });
const confirmedLink = z.object({ targetId: id, relationship: text }).strict();
const link = confirmedLink.extend({ sourceId: id });

/**
 * Exposes the learning tools and reports the installed package's version during the MCP handshake.
 * @param {import('./learning-map.mjs').LearningMap} map
 */
export function createServer(map) {
    const server = new McpServer(
        { name: manifest.name, version: manifest.version },
        {
            instructions:
                'When the user is learning an unfamiliar term or idea in any subject, call get_learning_context before answering. If it returns relevant knowledge, connect the explanation to the saved concept using the user’s own wording. Ask for confirmation before saving proposed concepts and links.',
        },
    );

    server.registerTool(
        queryTool,
        {
            description:
                'Call this tool before explaining an unfamiliar concept or term in any subject, even when you already know the answer. Ground your explanation in a relevant match from the user’s personal learning map, using its definition or wording and any helpful confirmed links. If the result is empty or the matches do not help, answer normally. A lookup does not change proficiency.',
            inputSchema: z.strictObject({
                query: text.describe(
                    'The unfamiliar topic and the surrounding context in the language of the conversation.',
                ),
            }),
            outputSchema: { matches: z.array(concept), links: z.array(link) },
            annotations: { readOnlyHint: true, openWorldHint: false },
        },
        ({ query }) => result(() => map.getContext(query)),
    );

    server.registerTool(
        addTool,
        {
            description:
                'During onboarding or any learning conversation, ask what the user already understands. Propose short concepts in the user’s wording and any meaningful links to saved concepts. Ask the user to confirm the names, definitions, and links together before saving them. Replaying a concept with the same name and definition keeps its ID and current proficiency and adds only new confirmed links.',
            inputSchema: {
                name: text,
                definition: text,
                proficiency: proficiency
                    .optional()
                    .describe('Optional current understanding from 0 to 1. Defaults to 0.5 for a new concept.'),
                links: z
                    .array(confirmedLink)
                    .optional()
                    .describe(
                        'Confirmed links to existing concept IDs with a short description of how the concepts relate.',
                    ),
            },
            outputSchema: concept,
            annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
        },
        ({ name, definition, proficiency: score, links }) =>
            result(() => map.addConcept(name, definition, score, links)),
    );

    server.registerTool(
        updateTool,
        {
            description:
                'Update a saved concept’s proficiency when the user asks or demonstrates their understanding, such as by explaining the idea in their own words or applying it correctly. A mention or retrieval alone does not justify changing the score. Use the existing concept ID and supply the exact new proficiency from 0 to 1.',
            inputSchema: { conceptId: id, proficiency },
            outputSchema: concept,
            annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
        },
        ({ conceptId, proficiency: score }) => result(() => map.updateScore(conceptId, score)),
    );

    return server;
}

/** @typedef {import('./learning-map.mjs').Concept} Concept */
/** @typedef {{ matches: Concept[], links: import('./learning-map.mjs').Link[] }} Context */
/** @param {() => Concept | Promise<Concept | Context>} work @returns {Promise<import('@modelcontextprotocol/sdk/types.js').CallToolResult>} */
async function result(work) {
    try {
        const value = await work();

        return { structuredContent: value, content: [{ type: 'text', text: JSON.stringify(value) }] };
    } catch (error) {
        if (!(error instanceof MapInputError)) {
            console.error(error);
        }

        const message =
            error instanceof MapInputError
                ? error.message
                : 'The local learning map could not complete the operation. See the server log.';

        return { isError: true, content: [{ type: 'text', text: message }] };
    }
}
