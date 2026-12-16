# Distribute one Node.js package

Publish the standalone learning-map MCP as one Node.js package for Windows, macOS, and Linux. Users with a supported
Node.js installation run the same setup command on each OS. Setup installs the model, registers the local server with
Codex, verifies the connection, and prints the onboarding prompt. The MCP exposes its local launch command for other
compatible agents. [Design and release verification](../design/local-learning-map-mcp.md)

Microsoft's Playwright MCP uses a Node.js package and a local launch command in Codex. The same distribution pattern
fits a tool that needs to access a local map and run inference on the user's device. The package requires Node.js and
can select native dependencies for the user's platform during installation. Platform-specific executables would shift
that work into the project's release builds and packaging. [Playwright MCP setup](https://github.com/microsoft/playwright-mcp)

Test the packaged release's setup and local launch on each supported OS and architecture. The release design records
the Node.js and inference runtime choices that determine compatibility.
