# Trestle-MCP

Trestle-MCP lets an agent explain unfamiliar ideas in any subject using concepts the user already
knows. It runs as a local Model Context Protocol (MCP) server and owns one map per OS user across projects. The agent
leads the conversation and assesses proficiency. The server stores the map and performs retrieval locally. This
standalone product has no dependency on the hosted mobile app or a paid inference API.

## Setup and first use

One Node.js package serves macOS, Windows, and Linux. `trestle-mcp setup --model-only` installs or verifies the
local model and prints the onboarding prompt. `trestle-mcp config` writes a machine-specific JSON definition to
standard output. It does not install the model, open the map, or change client settings. The definition runs
`trestle-mcp serve` over stdio and includes the absolute Node.js executable, launcher path, and data directory.
Clients that launch the server on the same machine can use that definition to share the map even if they filter
shell variables. Install the package in a persistent npm prefix to keep the launcher path stable.

`trestle-mcp setup --codex` prepares the model, registers the server, and checks discovery through the local Codex
App Server without starting a model turn. Bare `trestle-mcp setup` retains that behavior for existing installs.
[Distribution decision](../decisions/distribute-one-node-package.md)

Setup can be rerun after a successful or interrupted attempt. It reuses a verified model download and preserves the map.
When automatic Codex registration is selected, setup updates that entry. If connection verification fails after registration, setup
restores the previous entry or removes the entry it just created. It reports the failed step and tells the user they
can retry. Both setup modes print the onboarding prompt.

Onboarding starts when the user sends the prompt. The agent asks what they understand in a topic they are working on.
It proposes concepts in the user's wording and any meaningful links to existing concepts. The user confirms the proposed
concepts and links together before the agent saves them.

The tool descriptions guide the agent in the first release. The retrieval description asks the agent to check the map
before explaining an unfamiliar concept or term in any subject. If the map supplies useful context, the agent can use it
to build the explanation. An empty result lets the agent answer normally, including before onboarding. The write
descriptions ask the agent to save user-confirmed concepts and links, and to update an existing score when the user asks
or demonstrates understanding, such as by explaining an idea in their own words or applying it correctly. A companion
skill can be evaluated later if agents consistently miss parts of this workflow.

## Tool contracts

| Tool                    | Input                                                                                            | Behavior and result                                                                                                                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_learning_context`  | One required natural-language `query`.                                                           | Return up to three concepts ordered by relevance and the confirmed links between them. Each match includes its ID, name, definition, and proficiency. Return an empty match list if no concept qualifies.                                            |
| `add_concept`           | Name, short definition, optional proficiency, and optional confirmed links to existing concepts. | Save the concept and make it searchable. Omitted proficiency defaults to `0.5`. If name and definition both match a saved concept, return the existing record and retain its score. The result includes the concept ID, name, definition, and score. |
| `update_learning_score` | Concept ID and proficiency.                                                                      | Validate that the ID identifies a saved concept and that proficiency is a finite number from `0` to `1`, inclusive. Save the exact supplied value.                                                                                                   |

When `add_concept` receives confirmed links for a concept that already exists, it adds the new links to that concept.
Replaying a confirmed link leaves a single copy, and the duplicate save preserves the concept ID and current score.

Tool inputs use `proficiency` for the score, `conceptId` for the update ID, and `links` for an optional array of
`{ targetId, relationship }` objects. Retrieval returns `{ matches, links }`. Each returned link also includes
`sourceId`. Links are undirected and the endpoint order is canonical. Repeating the same endpoints and relationship
text stores one link. Distinct confirmed relationships can connect the same pair. Unknown IDs and self-links fail the
entire save, including any other links in that call. The score tool returns the updated concept. MCP reports invalid
tool inputs as tool errors.

The map retains saved concepts. The first release exposes tools for adding and retrieving concepts and updating
proficiency. A change in proficiency updates the score on the existing record. The agent decides when to write a
score. The server validates writes, including the target IDs supplied for links. An agent can supply an incorrect ID
even when the map retains every concept. A concept mention alone has no effect on proficiency. The map has no score
timestamp, score history, quiz answers, or evidence notes.

## Storage and retrieval

On a fresh install, Trestle-MCP uses its own OS-specific data directory. If that directory is absent and the previous
Learning Map MCP directory exists, Trestle-MCP opens the previous directory in place. An absolute
`TRESTLE_MCP_DATA_DIR` overrides the defaults. Existing client configurations can still pass an absolute
`LEARNING_MAP_DATA_DIR`. Codex setup writes the resolved path with the new variable and registers `trestle-mcp`.
Users can remove the old Codex entry after setup verifies the new one.

The MCP stores concepts and direct links in SQLite in the user's local application data. Confirmed relationships give
the agent a specific connection to explain, such as jitter reducing synchronized retries. The lookup only includes links
whose endpoints are both in the returned matches. [SQLite storage decision](../decisions/use-sqlite-for-the-local-knowledge-map.md)

The server runs Multilingual E5 Small on the CPU through ONNX Runtime in its Node.js process. It embeds the query and each
concept's name and definition, scans the saved vectors for cosine similarity, and applies a cutoff calibrated to favor
useful matches. Proficiency is returned separately from relevance.
[Local embedding decision](../decisions/use-multilingual-e5-small-for-local-retrieval.md)

## Release verification

- Generate a client configuration with a data path that contains spaces. Launch it in a standard MCP stdio client
  and verify tool discovery, the advertised package version, and creation of the map in that directory.
- Run setup on clean environments for each supported OS and architecture. Verify that the model installs, Codex connects,
  and setup prints the onboarding prompt after a successful connection. Verify local inference after setup without
  network access.
- Rerun setup with an existing map and verified model. Confirm that setup preserves both and updates the same `trestle-mcp` entry.
  Interrupt setup during model installation and retry. Force connection verification to fail after registration, then
  check that setup restores the prior entry or removes the new one and reports the failed step.
- Check default data paths on a fresh install and an upgrade. Confirm that the upgraded CLI opens the existing data
  directory and that an absolute path supplied by an MCP client takes precedence.
- Use a fresh map to check that setup leaves onboarding to the user. Confirm and save a concept, then retrieve it in a
  fresh conversation. Repeat the save with a new confirmed link and verify that the original ID and score persist.
  Replay the save and verify that the new link appears once.
- Check score updates for the endpoints of the allowed range, invalid values, an unknown ID, and exact persistence.
- Calibrate the retrieval cutoff with useful matches, unrelated examples, and near misses. Include paraphrases,
  cross-language queries, and queries that mix languages with English code terms. Verify that confirmed links appear
  only between returned concepts and that an unrelated query returns an empty list.
- Ask the same Codex model to explain jitter in fresh conversations with and without map access. Keep the prompt and
  code fixed. Check whether the map-assisted explanation uses what the user knows about synchronized retries to explain
  why jitter helps. Measure local embedding time and vector search time separately on representative maps.
- With the tool descriptions as guidance, ask Codex for an explanation on a non-coding topic. Check that it consults
  the map and uses a familiar concept when one is relevant.

## Automated npm releases

On each push to `main`, the publish workflow checks the exact name and version from `package.json` against the public
npm registry. If that version exists, the workflow skips it. A 404 starts release verification. Other registry errors
fail the run so a network or authentication error cannot trigger a publish.

For a new version, the workflow installs locked dependencies, runs `pnpm verify:push`,
then packs and uploads the tarball. The publish job checks the version again and sends that tarball to npm.
Runs share a queue. Rerun a failed workflow from `main` to retry the same version. If npm accepted the tarball on the
first attempt, the retry skips it. Before the next release, verify that a push with the current version skips publishing.
For the next intended release, verify that the new version appears on npm with GitHub Actions provenance.

In the npm settings for `trestle-mcp`, authorize `publish.yml` in the GitHub repository `farisabujolban/Trestle-MCP`
for direct publishing. Leave the environment field empty. Only the publish job requests an OIDC token.
Create the connection when the next release is ready. npm expires a new connection if it hasn't published successfully
within two days. [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/)
[Publishing decision](../decisions/use-npm-trusted-publishing.md)

## Release choices

The package uses Node's built-in SQLite driver and ONNX Runtime 1.23.2, whose npm artifact includes CPU binaries
for x64 and arm64 on Windows, macOS, and glibc-based Linux. The quantized
[Xenova export of Multilingual E5 Small](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78)
pins the tokenizer, configuration, and model by repository revision and SHA-256. Setup stages downloads in the model
directory and moves each file into place after verification. The map records the model identity and rejects opening
with an incompatible model. A future model change requires an embedding migration.

The release requires cosine similarity of at least `0.79` and at most `0.04` below the best match.
The second limit dropped irrelevant secondary matches that narrowly passed the absolute cutoff in two live Codex
queries. The intended concept still ranked first in each. On the 10-concept calibration map, the Spanish
synchronized-retry query scored 0.7955 and the mixed Japanese and English query scored 0.8723. The highest
unrelated or near-miss score in that suite was 0.7832. The cutoff is specific to the pinned model and sample.
Tests cover an English paraphrase, Spanish, mixed Japanese and English, non-coding topics, and queries that should
return an empty list. See the [retrieval fixtures](../../test/retrieval-cases.mjs).

## Observed release checks

The packaged CLI completed setup and Codex discovery on macOS arm64, macOS x64 under Rosetta, and Linux arm64 and
x64 in containers. Both Linux containers ran CPU retrieval with networking disabled. Windows runtime verification
is pending.

On macOS, interrupting the model download and rerunning setup recovered. Rerunning setup on a populated map preserved
the SQLite file and model byte for byte. A forced Codex MCP startup failure restored a prior entry and removed a new
one when there was no prior entry.

In live Codex conversations, the agent saved confirmed concepts and used them in fresh explanations after an explicit
request to call the MCP. It reused the user's auditorium-door analogy for jitter and salt-gate analogy for plasmolysis.
The same jitter prompt without the MCP produced a general explanation. Unguided prompts sometimes skipped retrieval.

On the macOS arm64 test laptop, median warm query embedding time was 6.4 ms over 30 runs. Median SQLite scan and
ranking time was 0.2 ms at 10 concepts, 9.4 ms at 1,000, and 105.2 ms at 10,000, over 25 warm scans of synthetic
in-memory maps.
