# Trestle-MCP

Trestle-MCP gives an agent a personal map of concepts you already know. The map is shared across your projects.
It uses SQLite and runs Multilingual E5 Small on your CPU. The map and embeddings stay on your device. An agent you
connect can receive matching concepts as tool results. There is no hosted app or inference API dependency.

## Install and set up

Use Node.js 22.22 or later in the 22.x line, or Node.js 24 or later. Trestle-MCP works with local MCP clients that
can launch a stdio server. The package targets x64 and arm64 on Windows, macOS, and glibc-based Linux. Install it
in a persistent npm prefix so any configured client can keep using the same launcher.

```sh
npm install --global --ignore-scripts trestle-mcp
trestle-mcp setup --model-only
trestle-mcp config
```

Setup verifies the pinned model and runs a CPU smoke test. The first run downloads about 135 MB. The `config` command
prints JSON with the absolute Node.js executable, launcher, and map directory for this machine. Merge the entry into
your client's configuration. Keep the generated paths on the machine where the client launches the server.

- **Claude Code.** Use the generated `mcpServers` entry in a project's `.mcp.json`, or register its command, arguments,
  and environment with `claude mcp add --scope user` for use across projects. [Claude Code MCP setup](https://code.claude.com/docs/en/mcp)
- **Cursor.** Merge the generated entry into `~/.cursor/mcp.json` for use across projects. [Cursor MCP setup](https://cursor.com/guides/coding-agent-mcp)
- **Copilot in VS Code.** Use the command and arguments in **MCP: Add Server**, choose **Global > Copilot Global**,
  and copy the generated environment into the server entry. Set `tools` to `["*"]` if editing the Copilot configuration
  directly and you want all three tools. [Copilot MCP configuration](https://code.visualstudio.com/docs/agents/reference/mcp-configuration)
- **Codex.** With the Codex CLI on your PATH, run `trestle-mcp setup --codex` for automatic registration and discovery.
  The original `trestle-mcp setup` command still selects this option.

Other local clients can use the generated command, arguments, and environment in their stdio settings. Once the
client shows the three tools, send the onboarding prompt from setup in a fresh conversation. If the agent skips
retrieval, ask it to call `get_learning_context` before explaining the topic. To repair the model, rerun
`trestle-mcp setup --model-only`. It preserves your map.

The map lives in `map.sqlite` under one of these user data directories.

| OS      | Directory                                                    |
| ------- | ------------------------------------------------------------ |
| Windows | `%LOCALAPPDATA%\Trestle-MCP`                                 |
| macOS   | `~/Library/Application Support/Trestle-MCP`                  |
| Linux   | `$XDG_DATA_HOME/trestle-mcp` or `~/.local/share/trestle-mcp` |

If you used the previous Learning Map MCP build, Trestle-MCP reuses its data directory when the new default directory
doesn't exist. Run `trestle-mcp setup --codex` to register the new name in Codex. After setup verifies the new registration,
you can remove the old entry with `codex mcp remove learning-map`.

See the [design](docs/design/trestle-mcp.md) for tool inputs, persistence behavior, and retrieval verification.

## Set up the tooling

Use Node 22.22.0 and pnpm 10.29.2 for project development. From the project root, run the locked
install and install the project-local Gitleaks binary. The Gitleaks installer supports macOS and Linux on arm64 and x64.
It uses Git, curl, tar, and shasum. The pnpm install also installs the Husky hooks.

```sh
pnpm install --frozen-lockfile
pnpm secrets:install
pnpm verify:push
```

## Checks and triggers

| Capability                                         | Command                                                                                   | Trigger                                                     |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Formatting and file conventions                    | `pnpm format:check` or `pnpm format` to fix                                               | Check, staged files before commit                           |
| Lint and maintainability                           | `pnpm lint` runs Oxlint, anti-slop rules, the complexity rule, and ESLint with CodeAnchor | Check, staged source before commit                          |
| Types                                              | `pnpm typecheck`                                                                          | Check                                                       |
| Unused files, exports, and dependency declarations | `pnpm unused:check`                                                                       | Check                                                       |
| Repository references and workflow drift           | `pnpm check:anchors` and `pnpm check:anchors:staged`                                      | Check and pre-commit respectively                           |
| Secret detection                                   | `pnpm secrets:staged` and `pnpm secrets:history`                                          | Pre-commit and on demand respectively                       |
| Commit messages                                    | `pnpm exec commitlint --edit <message-file>`                                              | Commit message hook, Conventional Commits                   |
| Tooling and MCP behavior                           | `pnpm test` covers repository checks, SQLite, MCP contracts, and setup recovery           | Pre-push and pull request CI                                |
| Dependency advisories                              | `pnpm audit:javascript`                                                                   | Pull request CI and on demand, requires registry access     |
| Dependency updates                                 | Dependabot for pnpm and GitHub Actions                                                    | Weekly once hosted on GitHub                                |
| Fast aggregate                                     | `pnpm check`                                                                              | Local, pre-push, and pull request CI via `pnpm verify:push` |

Format checks and other verification commands are read-only. The separate format command applies fixes.

To create the release tarball from this checkout, invoke the `pack` subcommand in pnpm. To include real CPU retrieval in `pnpm test`, set
`TRESTLE_MCP_TEST_MODEL` to the verified `models/multilingual-e5-small-761b726` directory under the user data directory
above. The test starts two MCP processes with a temporary map and uses the same package entry point as Codex.

## Release to npm

Bump the version in `package.json` for a release and push it to `main`. The [publish workflow](.github/workflows/publish.yml)
runs the checks and publishes the tarball to npm through Trusted Publishing. Versions already on npm are skipped.
See the [release design](docs/design/trestle-mcp.md#automated-npm-releases) for setup and recovery.
