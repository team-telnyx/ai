# Security Policy

## Supported versions

Each package in this repo is versioned and released on its own. Security fixes
go into the latest minor release of each package. Please upgrade to it before
reporting an issue.

| Package | Registry | Supported |
| --- | --- | --- |
| `@telnyx/agent-toolkit` | npm | latest 0.x minor |
| `telnyx-agent-toolkit` | PyPI | latest 0.x minor |
| `@telnyx/agent-cli` | npm | latest 0.x minor |
| `@telnyx/mcp` | npm | latest 0.x minor |
| `@telnyx/opencode` | npm | latest 0.x minor |

Skills, plugins, and guides are not versioned separately. Fixes land on the
`main` branch.

## Reporting a vulnerability

Please do not open public GitHub issues or pull requests for security problems.
That makes the problem visible to everyone, including attackers.

Report it privately in one of these ways:

- **GitHub private vulnerability reporting:** go to the
  [Security tab](https://github.com/team-telnyx/ai/security) and choose
  **Report a vulnerability**, or open
  [a new advisory](https://github.com/team-telnyx/ai/security/advisories/new)
  directly.
- **Email:** [security@telnyx.com](mailto:security@telnyx.com).

Include what you can of the following:

- the affected package and version, or the commit on `main`
- steps to reproduce, or a proof of concept
- the impact you expect

Telnyx's security team will triage your report and respond according to its
impact on Telnyx users and systems.
