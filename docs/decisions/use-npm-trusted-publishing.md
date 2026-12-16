# Publish npm releases from main with Trusted Publishing

Use GitHub Actions to publish each new `trestle-mcp` version from `main`. The version in `package.json` determines
the release. Check the exact version on npm so pushes with an already published version and retries are safe.

Manual publishing requires a maintainer to authenticate for each release. A long-lived npm credential in GitHub
would automate that step but would need storage and rotation. npm Trusted Publishing authorizes one workflow
and issues short-lived credentials. Only the publish job has permission to request them.

Maintainers select releases by bumping the package version. The pipeline verifies the release before publishing
its tarball. The npm package owner must authorize the workflow once before it can publish.
[Release behavior and verification](../design/trestle-mcp.md#automated-npm-releases)
