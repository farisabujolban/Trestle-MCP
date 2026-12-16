import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Tokenizer } from '@huggingface/tokenizers';
import { InferenceSession, Tensor } from 'onnxruntime-node';
import { installAsset } from './download.mjs';

const revision = '761b726dd34fb83930e26aab4e9ac3899aa1fa78';
const repository = 'Xenova/multilingual-e5-small';
export const modelId = `${repository}@${revision}/model_quantized.onnx`;

const files = [
    ['tokenizer.json', '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39'], // gitleaks:allow (public file checksum)
    ['tokenizer_config.json', 'a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b'], // gitleaks:allow (public file checksum)
    ['onnx/model_quantized.onnx', 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193'],
];

const dimensions = 384;
const contextLength = 512;

/** Installs the pinned model and runs a real CPU inference before Codex registration. @param {string} directory */
export async function prepareModel(directory) {
    for (const [file, sha256] of files) {
        const url = `https://huggingface.co/${repository}/resolve/${revision}/${file}`;
        await installAsset(join(directory, file), url, sha256);
    }

    const model = await openModel(directory);

    try {
        await model.embed('A local learning map connects familiar concepts to a new topic.', 'query');
    } finally {
        await model.close();
    }
}

/** Opens only local model files. @param {string} directory */
export async function openModel(directory) {
    const [tokenizer, configuration] = await Promise.all([
        readFile(join(directory, 'tokenizer.json'), 'utf8'),
        readFile(join(directory, 'tokenizer_config.json'), 'utf8'),
    ]);

    const encoder = loadTokenizer(tokenizer, configuration);

    const session = await InferenceSession.create(join(directory, 'onnx/model_quantized.onnx'), {
        executionProviders: ['cpu'],
        intraOpNumThreads: 2,
    });

    return {
        /** Applies E5's task prefix, mean pooling and L2 normalization. @type {import('./learning-map.mjs').Embed} */
        async embed(text, kind) {
            // Tokenize without special tokens so truncation keeps both sequence markers.
            const { ids } = encoder.encode(`${kind}: ${text}`, { add_special_tokens: false });
            const inputIds = [0, ...ids.slice(0, contextLength - 2), 2];
            const size = inputIds.length;

            const feeds = {
                input_ids: new Tensor('int64', BigInt64Array.from(inputIds, BigInt), [1, size]),
                attention_mask: new Tensor('int64', new BigInt64Array(size).fill(1n), [1, size]),
            };

            if (session.inputNames.includes('token_type_ids')) {
                Object.assign(feeds, { token_type_ids: new Tensor('int64', new BigInt64Array(size), [1, size]) });
            }

            const { last_hidden_state: output } = await session.run(feeds);

            try {
                if (
                    !(output.data instanceof Float32Array) ||
                    output.dims[1] !== size ||
                    output.dims[2] !== dimensions
                ) {
                    throw new Error('The model returned an unexpected embedding tensor.');
                }

                return pool(output.data);
            } finally {
                output.dispose();
            }
        },
        /** Releases the native inference session. */
        close: () => session.release(),
    };
}

/** @param {Float32Array} output */
function pool(output) {
    // There is no padding for a single input, so each token receives equal weight.
    const mean = new Float64Array(dimensions);

    for (let offset = 0; offset < output.length; offset += dimensions) {
        for (let index = 0; index < dimensions; index++) {
            mean[index] += output[offset + index];
        }
    }

    const norm = Math.hypot(...mean);

    if (!Number.isFinite(norm) || norm === 0) {
        throw new Error('The model produced an invalid embedding.');
    }

    // L2 normalization cancels the division by tokens in the mean.
    return Float32Array.from(mean, (value) => value / norm);
}

/** @param {string} tokenizer @param {string} configuration */
function loadTokenizer(tokenizer, configuration) {
    try {
        return new Tokenizer(JSON.parse(tokenizer), JSON.parse(configuration));
    } catch (error) {
        throw new Error('Could not read the pinned model tokenizer.', { cause: error });
    }
}
