# Releasing

Each package in this repo is versioned and released on its own. A GitHub
Release publishes **only** the package named by its tag.

| Release tag | Publishes | Version must match |
| --- | --- | --- |
| `agent-toolkit-vX.Y.Z` | npm `@telnyx/agent-toolkit` and PyPI `telnyx-agent-toolkit` | `tools/typescript/package.json` and `tools/python/pyproject.toml` |
| `agent-cli-vX.Y.Z` | npm `@telnyx/agent-cli` | `cli/package.json` |
| `mcp-vX.Y.Z` | npm `@telnyx/mcp`, then the MCP Registry | `tools/mcp/package.json` |
| `opencode-vX.Y.Z` | npm `@telnyx/opencode` | `plugins/opencode/package.json` |
| `migrate-vX.Y.Z` | npm `@telnyx/migrate` | `migration/package.json` |

Any other tag fails the publish workflows without publishing anything, as does a
tag whose version doesn't match the manifest. The mapping lives in
[`bin/release-target`](bin/release-target).

Version agreement, install smoke tests and other repo checks are described in
[MAINTAINING.md](MAINTAINING.md).

## Steps

1. Open a PR that bumps the version and moves the package's `Unreleased`
   CHANGELOG section under the new version. Call out breaking changes under a
   **Breaking** heading. Merge it.
2. Create a GitHub Release (needs write access) targeting `main`, with the tag
   from the table, for example `agent-cli-v0.5.0`. Use the CHANGELOG section as
   the release notes. The workflows publish from the tagged commit; they don't
   check that it is on `main`, so always target `main`.
3. Watch the **Publish npm** and **Publish PyPI** runs. After a successful
   publish, the workflows also push a package tag such as
   `@telnyx/agent-cli@0.5.0` or `telnyx-agent-toolkit@0.4.0`.
4. Check the published package installs and runs, for example
   `npx -y @telnyx/agent-cli@0.5.0 --help`.

Pre-releases use a suffix that starts with a letter (`agent-cli-v0.5.0-beta.1`,
with the same version in `package.json`) and are always published under a
matching npm dist-tag (`beta`), never `latest`. For `agent-toolkit`,
`pyproject.toml` must hold the same string (`0.5.0-beta.1`); PyPI normalizes it
to `0.5.0b1`. The PyPI workflow publishes whatever version
`pyproject.toml` declares; pip skips pre-releases unless asked for them.

To re-run a single package without a new release, use **Run workflow** on
**Publish npm** (choose the package) or **Publish PyPI**. Versions that are
already published are skipped.

## Rollback

Published versions can't be overwritten. Rolling back needs a person with
publish rights on the `@telnyx` npm org or the PyPI project (CI only has OIDC
publish access). To roll back:

- **npm:** point `latest` at the previous version with
  `npm dist-tag add <package>@<previous> latest`, deprecate the bad version with
  `npm deprecate <package>@<bad> "<reason>"`, then ship a fixed patch release.
- **PyPI:** yank the bad version in the project settings (installs pinned to it
  still work, new resolves skip it), then ship a fixed patch release.
