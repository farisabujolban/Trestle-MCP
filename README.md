# Trestle-MCP

Trestle-MCP gives an agent a personal map of concepts you already know. The map is shared across your projects.
It uses SQLite and runs Multilingual E5 Small on your CPU. The map and embeddings stay on your device. An agent you
connect can receive matching concepts as tool results. There is no hosted app or inference API dependency.

## Install and set up

Use Node.js 22.22 or later in the 22.x line, or Node.js 24 or later. The package targets x64 and arm64 on Windows,
macOS, and glibc-based Linux. For Codex setup, install the Codex CLI and make sure `codex` is on your PATH. The setup
check uses the Codex App Server and does not require a Codex sign-in. Start a signed-in Codex session to use the map in
a conversation.

Install the release tarball in a persistent npm prefix. The bundled CPU libraries work with installation scripts
disabled.

```sh
npm install --global --ignore-scripts ./trestle-mcp-0.1.0.tgz
trestle-mcp setup
```

Setup verifies the pinned model files and runs a CPU smoke test. The first run downloads about 135 MB. Setup registers
`trestle-mcp` in Codex and checks that Codex can discover all three tools. After it prints the onboarding prompt,
send the prompt in a fresh conversation. Rerun the same setup command to verify or repair model files. Your saved map
is preserved.

For another MCP client, run `trestle-mcp setup --model-only`, then configure it to launch `trestle-mcp serve`
over stdio. If the client requires an executable path, use the absolute Node.js executable as the command and pass the
installed package's `src/cli.mjs` path and `serve` as arguments. If the client filters your environment and you use
a custom data directory, pass its absolute path as `TRESTLE_MCP_DATA_DIR` in the MCP registration. If an agent skips
retrieval, ask it to call `get_learning_context` before explaining the topic.

The map lives in `map.sqlite` under one of these user data directories.

| OS      | Directory                                                    |
| ------- | ------------------------------------------------------------ |
| Windows | `%LOCALAPPDATA%\Trestle-MCP`                                 |
| macOS   | `~/Library/Application Support/Trestle-MCP`                  |
| Linux   | `$XDG_DATA_HOME/trestle-mcp` or `~/.local/share/trestle-mcp` |

If you used the previous Learning Map MCP build, Trestle-MCP reuses its data directory when the new default directory
doesn't exist. Run `trestle-mcp setup` to register the new name in Codex. After setup verifies the new registration,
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
