# Maintaining

How this repo keeps itself clean between releases. Releases themselves are
covered in [RELEASING.md](RELEASING.md).

## Automated checks

| Workflow | When | What it does |
| --- | --- | --- |
| [Version check](workflows/version-check.yml) | PRs, pushes to `main` | Fails if the agent-toolkit versions (`tools/typescript/package.json`, `tools/python/pyproject.toml`, `telnyx_agent_toolkit.__version__`) differ, or a `package-lock.json` root version differs from its `package.json`. On PRs, warns (never fails) when a package's shipped files changed but its version didn't. Reports plugin-manifest versions without enforcing them. |
| [Install smoke](workflows/install-smoke.yml) | Mondays, or **Run workflow** | Installs the published `latest` of `@telnyx/agent-cli`, `@telnyx/agent-toolkit`, `@telnyx/opencode` (Node 20.20.2 and 22) and `telnyx-agent-toolkit` (Python 3.11 and 3.12) in clean runners and checks they import and list tools. No API key, no Telnyx API calls. A scheduled failure opens or comments on the issue **Install smoke failing**. |
| [Weekly digest](workflows/weekly-digest.yml) | Mondays, or **Run workflow** | Updates the single issue **Weekly repo health digest**: open PRs, PRs from non-maintainers older than 30 days with no maintainer reply, stale branches, open security alerts, npm/PyPI `latest` vs `main`, and open auto-generated skills PRs. |
| [Dependabot auto-merge](workflows/dependabot-automerge.yml) | Dependabot PRs | When every update in the PR is a semver patch/minor of a dev dependency or a GitHub Action, adds an approval and (only once repo auto-merge is on) enables auto-merge. That approval doesn't satisfy branch protection: a code owner still approves, and auto-merge then lands the PR when checks pass. Everything else waits for a person. |

[Dependabot](dependabot.yml) opens at most one grouped minor/patch PR per
ecosystem each Monday, waits 7 days after an upstream release before proposing
it, and opens majors separately.

Shipped files, for the bump warning: `cli/src`, `cli/bin`,
`tools/typescript/src`, `tools/python/telnyx_agent_toolkit`, `tools/mcp/src`,
`plugins/opencode/src`.

Plugin-manifest versions (`plugin.json`, `.claude-plugin/marketplace.json`,
`gemini-extension.json`, `agent.json`) don't agree today. They are reported
only, until there is a version policy for them.

## Run the scripts locally

From the repo root, with Python 3.11+ and an authenticated `gh` for the digest:

```bash
python3 scripts/check-versions.py                      # agreement gate
python3 scripts/check-versions.py --bump-check origin/main
python3 scripts/check-versions.py --registry           # npm/PyPI latest vs your checkout
python3 scripts/weekly-digest.py --dry-run             # print the digest, post nothing
```

Post the digest from the workflow, not locally: it only updates an issue opened
by `github-actions`, so a local run with your own token would open a duplicate.

## Triage rotation

- Give external issues and PRs a first reply within 3 business days, even if
  it is only "seen, looking at it next week".
- Work through the weekly digest issue on Mondays: answer the unanswered PRs,
  close or rebase stale ones, and delete stale branches that have no PR.
- Fix or ticket an **Install smoke failing** issue the day it opens; it means
  a published package doesn't install or import for users.

## Required checks (planned)

Repo auto-merge is off and `main` has no required checks yet, so the Dependabot
workflow only approves; its auto-merge step prints a notice and does nothing.
Once `main` has been green for 7 consecutive days, add required status checks
(including the **version agreement** job of the Version check workflow), then
turn on repo auto-merge. From then on a code owner approves an eligible
Dependabot PR and auto-merge lands it when the required checks pass.
