# AGENTS.md

Operating instructions for AI coding agents working **on** this repo, and for runtime agents **consuming** it.

This is the single source of agent instructions for this repo. Cursor, Windsurf and other tools that support [AGENTS.md](https://agents.md/) read it directly; Claude Code loads it through `.claude/CLAUDE.md`, which imports it. Don't add per-tool copies of these rules: change this file instead.

It complements `README.md` (human-facing), `.github/CONTRIBUTING.md` (contribution flow), `.github/MAINTAINING.md` (repo checks) and `.github/RELEASING.md` (releases). When in doubt, prefer the commands here.

---

## What this repo is

The one-stop shop for AI agents and AI-first developers building with Telnyx. It contains agent toolkits (Python/TypeScript), an agent CLI, a migration planner, per-product plugins for Claude Code / Cursor / Gemini CLI / OpenCode, an MCP proxy and MCP app servers, <!-- SKILL_COUNT -->247<!-- /SKILL_COUNT --> Agent Skills, and operational guides.

---

## Working on this repo

### Hard rules

- **`providers/` is generated.** `./scripts/sync-skills.sh` writes `providers/claude/plugins/<plugin>/skills/` and `providers/cursor/plugin/skills/` from `skills/`. Never hand-edit those trees: edit the source under `skills/`, run the script and commit both.
- **Generated skills are fixed upstream.** A skill whose `SKILL.md` frontmatter has a `generated_by:` field is regenerated from the Telnyx OpenAPI specifications by an automated pipeline outside this repo, and the next update overwrites any edit made here. Don't PR changes to them; open an issue instead. See [Editing skills](#editing-skills).
- **The toolkit tool catalog is generated.** `tools/catalog/generate.py` writes `tools/python/telnyx_agent_toolkit/shared/tool_definitions.py` and `tools/typescript/src/shared/tool-definitions.ts` from `tools/catalog/tools.json`. Edit the manifest, run `python3 tools/catalog/generate.py` and commit all three.
- **Install per package.** Each package owns its own `package.json` (or `pyproject.toml`) and `node_modules/`. Don't run `npm install` at the repo root to install package dependencies, and don't introduce a root-level test runner.
- **No secrets.** Never commit credentials, API keys or `.env` files. Follow the existing `.env.example` files.
- **No internal references.** This repo is public. Don't commit issue-tracker keys, internal hostnames, internal repo names or local home-directory paths; the leak gate fails on them (see [CI gates](#ci-gates)).
- **Conventional Commits.** PR titles and commit messages start with a type prefix (`feat:`, `fix:`, `chore:`, `docs:`, ...).
- **Signed commits.** Sign your commits; the maintainers' setup expects verified signatures.

### Setup

The packages are independent: install each one you work on from its own directory.

```bash
# Root tooling (only for `npm run test:guides*`)
npm ci

# Per package
cd cli && npm ci
cd migration && npm ci
cd tools/typescript && npm ci
cd tools/mcp && npm ci
cd tools/mcp-apps && npm ci
cd plugins/opencode && npm ci --legacy-peer-deps
cd tools/python && pip install -e ".[dev]"
```

Toolchain floors: Python 3.11+ (`tools/python/pyproject.toml`); Node 20.20.2+ for `tools/typescript/`, 20+ for `migration/`, 18+ for `cli/` and `tools/mcp/`. `plugins/opencode` also needs [Bun](https://bun.sh) to build.

### Test / build / lint

Run the suite for the package you touched before declaring a task done. Don't run all of them.

| Package | Command |
| --- | --- |
| `cli/` | `cd cli && npm test` |
| `migration/` | `cd migration && npm run check` |
| `tools/python/` | `cd tools/python && pytest` |
| `tools/typescript/` | `cd tools/typescript && npm test`. Cross-language parity: `npm run test:parity`, which imports the Python toolkit from `tools/python/`. It needs a Python 3.11+ interpreter with the toolkit's dependencies installed, for example `pip install -e tools/python` in the venv that `PYTHON` points at (default `python3`) |
| `tools/mcp/` | `cd tools/mcp && npm run build` |
| `tools/mcp-apps/` | `cd tools/mcp-apps && npm run typecheck && npm run build && npm test` |
| `plugins/opencode/` | `cd plugins/opencode && npm run typecheck && npm run test:unit && npm run build` |
| `guides/` | `npm run test:guides` (from root) |
| Guides API tests | `npm run test:guides-api` (from root; skipped without `TELNYX_API_KEY`) |
| `skills/` | `./scripts/check-skills-sync.sh && ./scripts/check-skill-count.sh` |

`migration/`'s `npm run check` runs typecheck, tests, build, `validate-knowledge --strict` and the fixture evals, the same steps as its CI job.

Tests that call the Telnyx API skip or fail without `TELNYX_API_KEY`. For an offline Python run, use the CI command: `pytest --ignore=tests/test_integration.py --ignore=tests/test_integration_ci.py --ignore=tests/test_e2e_telemetry.py`.

### CI gates

Every pull request runs these checks. Run the matching script locally before pushing.

| Gate | Workflow | Run locally | Fails when |
| --- | --- | --- | --- |
| Leak gate | `leak-gate.yml` | `bash scripts/check-internal-refs.sh` | A tracked file contains an issue-tracker key, internal hostname, internal tool link, internal repo name or `/Users/...` path. Legitimate hits go in `scripts/internal-refs-allowlist.txt` with a reason. Hits in `providers/`, in skills with `generated_by:`, and in the Twilio-migration paths (`skills/telnyx-twilio-migration/`, `skills/telnyx-kit-twilio-switch/`, their contract test and workflow) are reported but don't fail; fix those at the source. |
| Version agreement | `version-check.yml` | `python3 scripts/check-versions.py` | The agent-toolkit versions in `tools/typescript/package.json`, `tools/python/pyproject.toml` and `telnyx_agent_toolkit.__version__` differ, or the `package-lock.json` root version differs from `package.json` for agent-toolkit (`tools/typescript/`), agent-cli (`cli/`), mcp (`tools/mcp/`) or opencode (`plugins/opencode/`). `migration/` isn't checked. It also warns (never fails) when shipped files changed without a version bump. |
| Skills in sync | `integration-tests.yml` | `./scripts/check-skills-sync.sh` | `providers/` doesn't match `skills/`. Fix by running `./scripts/sync-skills.sh`. |
| Skill count | `integration-tests.yml` | `./scripts/check-skill-count.sh` | A `SKILL_COUNT` marker in `README.md` or `AGENTS.md` doesn't match the number of `skills/*/SKILL.md` files. |
| CLI syntax | `integration-tests.yml` | `./scripts/check-cli-syntax.sh` | Docs or manifests use deprecated `@telnyx/api-cli` command syntax. |
| Claude developer kit | `integration-tests.yml` | `node scripts/check-claude-developer-kit.mjs`, then `npx @anthropic-ai/claude-code plugin validate providers/claude/plugins/telnyx-developer-kit` and `npx @anthropic-ai/claude-code plugin validate .` | The `telnyx-developer-kit` connector, packaged skills or submission contract drift, or a Claude plugin or marketplace manifest is invalid. CI pins the Claude Code version in the workflow. |
| Link check | `link-check.yml` | `lychee --config .lychee.toml --offline --root-dir "$PWD" README.md 'guides/**/*.md' cli/README.md 'tools/**/README.md' 'plugins/**/README.md' skills/README.md --exclude-path node_modules` | A link between files in this repo is broken. PRs check offline; the weekly run also checks external links. |
| Toolkit catalog | `toolkit-catalog.yml` | `python3 tools/catalog/generate.py && git diff --exit-code -- tools/` | The generated tool definitions don't match `tools/catalog/tools.json`. |

`integration-tests.yml` also runs the package unit tests and builds. Path-gated workflows run only when their paths change: `migration-planner.yml` (`migration/`), `cli-install.yml` (`cli/`), `release-doctor.yml` (the toolkits and `cli/src/`) and `twilio-migration-public-contracts.yml` (the `telnyx-twilio-migration` skill, its provider copies and `tests/test_twilio_migration_contracts.py`). `.github/MAINTAINING.md` describes the scheduled checks.

### Releases

Each package is versioned and released on its own. A GitHub Release publishes only the package its tag names; `.github/bin/release-target` maps the tag and fails if the version doesn't match the manifest. Steps and rollback are in `.github/RELEASING.md`.

| Release tag | Publishes | Version must match |
| --- | --- | --- |
| `agent-toolkit-vX.Y.Z` | npm `@telnyx/agent-toolkit` and PyPI `telnyx-agent-toolkit` | `tools/typescript/package.json` and `tools/python/pyproject.toml` |
| `agent-cli-vX.Y.Z` | npm `@telnyx/agent-cli` | `cli/package.json` |
| `mcp-vX.Y.Z` | npm `@telnyx/mcp`, then the MCP Registry | `tools/mcp/package.json` |
| `opencode-vX.Y.Z` | npm `@telnyx/opencode` | `plugins/opencode/package.json` |
| `migrate-vX.Y.Z` | npm `@telnyx/migrate` | `migration/package.json` |

### Where things live

| Path | What it contains |
| --- | --- |
| `skills/` | Canonical agent skills (SKILL.md files). <!-- SKILL_COUNT -->247<!-- /SKILL_COUNT --> skills covering messaging, voice, numbers, AI, IoT, WebRTC, Twilio migration. |
| `providers/claude/` | Claude Code plugin packaging: one plugin per product under `providers/claude/plugins/<plugin>/`. Skills synced from `skills/` by `scripts/sync-skills.sh`. Don't edit the `skills/` trees by hand. |
| `providers/cursor/` | Cursor plugin packaging: every skill under `providers/cursor/plugin/skills/`, synced from `skills/` by `scripts/sync-skills.sh`. Don't edit by hand. |
| `submission/` | Reviewer-facing submission handoff material kept outside distributable plugin archives. |
| `plugins/opencode/` | OpenCode plugin (auth + TUI for Telnyx-hosted models). |
| `tools/python/` | Python agent toolkit (PyPI: `telnyx-agent-toolkit`). |
| `tools/typescript/` | TypeScript agent toolkit (npm: `@telnyx/agent-toolkit`). |
| `tools/catalog/` | `tools.json`, the shared tool catalog for both toolkits, and `generate.py`, which writes each toolkit's tool definitions. |
| `tools/mcp/` | MCP proxy server for the generic Telnyx API MCP endpoint. |
| `tools/mcp-apps/` | Focused app-layer MCP servers with MCP Apps UI resources. |
| `cli/` | Agent CLI for provisioning Telnyx infrastructure (npm: `@telnyx/agent-cli`). |
| `migration/` | Migration planner (`@telnyx/migrate`): local scan, flow classification prompt, plan generator, competitor knowledge base and evals. |
| `guides/` | Step-by-step operational guides. |
| `tests/` | Root tests: guide structure (`guides.test.ts`), guide API smoke tests (`guides-api.test.ts`) and the Twilio-migration public contracts (`test_twilio_migration_contracts.py`, run by `twilio-migration-public-contracts.yml`). |
| `scripts/sync-skills.sh` | Routes `skills/` → `providers/claude/plugins/*/skills/` and syncs all skills to `providers/cursor/plugin/skills/`. |
| `scripts/check-*` | Repo check scripts. `check-internal-refs.sh`, `check-versions.py`, `check-skills-sync.sh`, `check-skill-count.sh`, `check-cli-syntax.sh` and `check-claude-developer-kit.mjs` are the [CI gates](#ci-gates); `check-claude-mcp-declarations.test.mjs` is a local test that no workflow runs (`node --test scripts/check-claude-mcp-declarations.test.mjs`). |
| `agent.json` | Top-level agent manifest (capabilities, auth, endpoints). |
| `plugin.json`, `mcp.json` | Agent Plugins (agent-plugins.org) manifest bundling `skills/` + the hosted MCP server. |
| `.claude-plugin/` | Claude Code marketplace metadata. |
| `.cursor-plugin/` | Cursor marketplace metadata. |
| `gemini-extension.json` | Gemini CLI extension manifest. |
| `.github/` | Workflows, release scripts (`.github/bin/`), `CONTRIBUTING.md`, `MAINTAINING.md`, `RELEASING.md`. |

### Editing skills

`skills/` is the canonical source **within this repo**: the `providers/` copies derive from it. But not every skill is editable here. Check the skill's `SKILL.md` frontmatter first:

- **Has a `generated_by:` field** (most skills): the skill is regenerated from the official Telnyx OpenAPI specifications by an automated pipeline outside this repo, and a daily auto-update PR overwrites any direct edit. Don't PR changes to these. Open an issue describing the problem instead; code-example errors are fixed upstream in the spec.
- **No `generated_by:` field**: the skill is hand-authored. PRs welcome. After editing, run:

```bash
./scripts/sync-skills.sh
```

This propagates the change to `providers/claude/` and `providers/cursor/`. Commit the sync output in the same PR as the skill edit, and check with `./scripts/check-skills-sync.sh`. If you add or remove a skill, also update the `SKILL_COUNT` markers in `README.md` and this file (`./scripts/check-skill-count.sh` tells you the number).

One exception inside hand-authored skills: embedded SDK reference files (`telnyx-twilio-migration/sdk-reference/`, `telnyx-twilio-migration/references/sdk-api-details/`, and `telnyx-webrtc-client-*/references/webrtc-server-api.md`) are pipeline-managed and will also be overwritten. Treat those like generated content.

### Editing `agent.json`

The capability list in `agent.json` is the source of truth for what Telnyx surfaces to runtime agents. When adding a capability, also add the corresponding skill under `skills/` and the guide under `guides/` referenced by the `guide` field.

### Code style

- TypeScript: strict mode (every package's `tsconfig.json` targets ES2022), ESM where the package supports it.
- Python: 3.11+, PEP 8, type hints required for public functions.
- Markdown: GitHub-flavored. Use ATX headings (`#`, not underlines).

### Commit and PR conventions

- Conventional Commits prefix in the title (`feat:`, `fix:`, `chore:`, `docs:`).
- Sign commits (the maintainers' setup expects verified signatures).
- One concern per PR: don't bundle skill edits with toolkit refactors. Keep skill regenerations (`scripts/sync-skills.sh`) in the same PR as the skill source change.
- Reference the issue number in the PR description if one exists.
- Write for a public audience: no internal ticket keys, hostnames or repo names in code, commits or PR descriptions.

### Don'ts

- Don't edit files under `providers/claude/plugins/*/skills/` or `providers/cursor/plugin/skills/` directly. They are generated: edit the source under `skills/` and run `./scripts/sync-skills.sh`.
- Don't edit skills that have `generated_by:` in their frontmatter.
- Don't edit the generated toolkit tool definitions; edit `tools/catalog/tools.json` and run `tools/catalog/generate.py`.
- Don't introduce a root-level test runner. Each package has its own.
- Don't commit credentials, API keys, or `.env` files. Use the patterns in existing `.env.example` files.
- Don't `npm install` at the root and expect it to install package dependencies. Each package has its own `package.json` and `node_modules/`.
- Don't add new top-level directories without updating this file and `README.md`'s table of contents.
- Don't add tool-specific copies of these rules (`.cursorrules`, `.cursor/rules/`, `.windsurf/`). Change this file.

---

## Consuming this repo as a runtime agent

If you are an AI agent **using** Telnyx (not modifying this repo), the entry points are:

| You want to…                                              | Start here                                                              |
| --------------------------------------------------------- | ----------------------------------------------------------------------- |
| Discover Telnyx capabilities                              | `/agent.json` (this repo) or `https://telnyx.com/agents/start`          |
| Generate Telnyx code with a coding assistant              | Install the plugin: `team-telnyx/ai` marketplace (Claude / Cursor / Gemini / OpenCode) — see `README.md` |
| Use Telnyx APIs from an agent framework (OpenAI function calling, LangChain, CrewAI, Vercel AI SDK) | `tools/python/` or `tools/typescript/`                                   |
| Talk to Telnyx via MCP                                    | `https://api.telnyx.com/v2/mcp` (Bearer auth) — proxy in `tools/mcp/`   |
| Provision Telnyx infrastructure programmatically          | `cli/` — `npm install -g @telnyx/agent-cli`                                   |
| Plan a migration from Twilio, Vonage, Vapi and others     | `migration/` — `npx @telnyx/migrate scan`, or the `telnyx-migration` skill    |
| Get an API key as an agent                                | `https://telnyx.com/agent-signup.md` (bot challenge signup, including email handling)   |

### Auth (for runtime consumers)

- **API keys**: Bearer token, `Authorization: Bearer <key>`. Get one via the portal or programmatically via `https://telnyx.com/agent-signup.md`.
- **OAuth**: Metadata at `https://telnyx.com/.well-known/oauth-authorization-server`.
- **MCP**: Bearer auth against `https://api.telnyx.com/v2/mcp`. Card at `https://telnyx.com/.well-known/mcp/server-card.json`.

See `agent.json` (`auth` block) for the canonical auth contract.

### Discovery surfaces

| Surface                                          | URL                                                       |
| ------------------------------------------------ | --------------------------------------------------------- |
| Agent fast path (entry point)                    | `https://telnyx.com/agents/start`                         |
| Agent manifest                                   | `https://telnyx.com/.well-known/agent-card.json`          |
| Agent access (signup contract)                   | `https://telnyx.com/.well-known/agent-access.json`        |
| Agent skills index                               | `https://telnyx.com/.well-known/agent-skills/index.json`  |
| MCP server card                                  | `https://telnyx.com/.well-known/mcp/server-card.json`     |
| OpenAPI spec                                     | `https://telnyx.com/.well-known/openapi.json`             |
| llms.txt                                         | `https://telnyx.com/llms.txt`                             |
| Capability index                                 | `https://telnyx.com/ai/capabilities.json`                 |
| Pricing                                          | `https://telnyx.com/ai/pricing.json`                      |

---

## Reporting issues

- **Bugs / feature requests**: open an issue.
- **Security issues**: see `.github/SECURITY.md` — do not file public issues for vulnerabilities.

---

_Last reviewed: 2026-12-09_
