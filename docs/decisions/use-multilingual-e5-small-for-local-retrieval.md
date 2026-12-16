# Use Multilingual E5 Small for local retrieval

Use `intfloat/multilingual-e5-small` as the default embedding model for the standalone learning-map MCP tool. Setup
will download a pinned model artifact and verify that it can generate embeddings locally. After setup, retrieval runs
offline.

Run the ONNX model on the CPU inside the MCP's Node.js process. ONNX Runtime provides prebuilt Node.js CPU binaries for
Windows, macOS, and Linux. This fits the single-package distribution. The [release design](../design/local-learning-map-mcp.md) records the pinned model
artifact and runtime. [ONNX Runtime platform support](https://onnxruntime.ai/docs/get-started/with-javascript/node.html#supported-versions),
[Distribution decision](distribute-one-node-package.md)

## Why this model

A user may confirm a definition in one language and later ask about the concept in another. The map keeps the wording the
user confirmed. A multilingual model lets the tool search that wording directly, and the coding agent can explain the
result in the language of the conversation. The model card reports support for roughly 100 languages and notes that
quality can vary across them. [Multilingual E5 Small model card](https://huggingface.co/intfloat/multilingual-e5-small)

English-only BGE Small fits an English map. Using it for other languages would require translation in the retrieval
workflow. Qwen3 Embedding 0.6B is a larger multilingual alternative to evaluate if E5 Small misses relevant concepts in
the languages users rely on. [BGE Small model card](https://huggingface.co/BAAI/bge-small-en-v1.5),
[Qwen3 Embedding model card](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B)

## How this fits retrieval

Use the same pinned model for concept and query embeddings. E5 expects the `passage: ` prefix for stored concepts and
`query: ` for search text, including text in other languages. Store the concept embeddings in SQLite and rank matches
by cosine similarity in the MCP process. Rebuild saved embeddings if a model change makes them incompatible with new
query embeddings. [SQLite storage decision](use-sqlite-for-the-local-knowledge-map.md)

Validate cross-language matches and queries that mix languages with English coding terms. Measure query embedding time on
a representative laptop with the artifact that setup will install.
