# Telnyx AI

[![Integration Tests](https://github.com/team-telnyx/ai/actions/workflows/integration-tests.yml/badge.svg?branch=main)](https://github.com/team-telnyx/ai/actions/workflows/integration-tests.yml)
[![npm @telnyx/agent-cli](https://img.shields.io/npm/v/@telnyx/agent-cli?label=%40telnyx%2Fagent-cli)](https://www.npmjs.com/package/@telnyx/agent-cli)
[![npm @telnyx/agent-toolkit](https://img.shields.io/npm/v/@telnyx/agent-toolkit?label=%40telnyx%2Fagent-toolkit)](https://www.npmjs.com/package/@telnyx/agent-toolkit)
[![PyPI telnyx-agent-toolkit](https://img.shields.io/pypi/v/telnyx-agent-toolkit?label=telnyx-agent-toolkit)](https://pypi.org/project/telnyx-agent-toolkit/)
[![npm @telnyx/mcp](https://img.shields.io/npm/v/@telnyx/mcp?label=%40telnyx%2Fmcp)](https://www.npmjs.com/package/@telnyx/mcp)
[![npm @telnyx/migrate](https://img.shields.io/npm/v/@telnyx/migrate?label=%40telnyx%2Fmigrate)](https://www.npmjs.com/package/@telnyx/migrate)
[![License: MIT](https://img.shields.io/github/license/team-telnyx/ai)](LICENSE)

Everything an AI agent, or a developer working with one, needs to build on Telnyx: plugins for coding assistants, the hosted Telnyx MCP server, <!-- SKILL_COUNT -->247<!-- /SKILL_COUNT --> Agent Skills, agent toolkits for Python and TypeScript, an agent CLI, a migration planner, and curl-first guides. It also covers account management: signup, and funding an account with ACP, MPP or x402 payments.

## Start here

Find the tool you use, run the command, then follow the link for the rest of the setup. Most paths also need a Telnyx API key: see [Get an API key and check it works](#get-an-api-key-and-check-it-works).

| I use… | Run | Then |
| --- | --- | --- |
| **Claude Code** | `/plugin marketplace add team-telnyx/ai`<br>`/plugin install telnyx-developer-kit@telnyx` | Add product plugins: [Claude Code](#claude-code) |
| **Cursor** | `npx skills add team-telnyx/ai --skill telnyx-messaging-python --agent cursor` | Browse other skills with `--list`, then add the hosted MCP server: [Cursor](#cursor) |
| **Gemini CLI** | `gemini extensions install https://github.com/team-telnyx/ai` | Set your key: [Gemini CLI](#gemini-cli) |
| **OpenCode** | `opencode plugin @telnyx/opencode` | [OpenCode](#opencode) |
| **Codex** | `codex mcp add telnyx --url https://api.telnyx.com/v2/mcp --bearer-token-env-var TELNYX_API_KEY` | Add skills, e.g. `npx skills add team-telnyx/ai --skill telnyx-messaging-python --agent codex`: [Codex](#codex) |
| **Any MCP client** | Point it at `https://api.telnyx.com/v2/mcp` | [Model Context Protocol (MCP)](#model-context-protocol-mcp) |
| **Python agent** (OpenAI, LangChain, CrewAI) | `pip install telnyx-agent-toolkit` | [Python toolkit](#python) |
| **TypeScript agent** (OpenAI, LangChain.js, Vercel AI SDK) | `npm install @telnyx/agent-toolkit` | [TypeScript toolkit](#typescript) |
| **Terminal or CI** | `npx -y @telnyx/agent-cli status` | [Agent CLI](#agent-cli) |
| **Migrating from another provider** | `npx @telnyx/migrate scan` | [Migration Planner](#migration-planner) |
| **OpenClaw or Hermes** | Pick a provider plugin | [Agent harnesses](#agent-harnesses) |

## Get an API key and check it works

1. Create an account at [telnyx.com/sign-up](https://telnyx.com/sign-up), then create a key on the [API Keys](https://portal.telnyx.com/#/app/api-keys) page of the portal. Agents can sign up programmatically with [`telnyx.com/agent-signup.md`](https://telnyx.com/agent-signup.md).
2. Export it:

   ```sh
   export TELNYX_API_KEY="KEY_..."
   ```

3. Check it with a read-only call. Either command works:

   ```sh
   npx -y @telnyx/agent-cli status    # balance, numbers, profiles, connections, assistants
   curl -s https://api.telnyx.com/v2/balance -H "Authorization: Bearer $TELNYX_API_KEY"
   ```

   If `TELNYX_API_KEY` is unset, the CLI exits with `No Telnyx API key found`. If the key is missing or wrong, the curl call returns `401` with error `10009` ("Authentication failed").

## Contents

- [Coding assistants](#coding-assistants): [Claude Code](#claude-code), [Cursor](#cursor), [Gemini CLI](#gemini-cli), [OpenCode](#opencode), [Codex](#codex), [Agent Plugins manifest](#agent-plugins-manifest-any-compatible-client)
- [Model Context Protocol (MCP)](#model-context-protocol-mcp): hosted endpoints, local proxy, MCP Apps
- [Agent Skills](#agent-skills)
- [Agent Toolkit](#agent-toolkit): [Python](#python), [TypeScript](#typescript)
- [Agent CLI](#agent-cli)
- [Migration Planner](#migration-planner)
- [Guides](#guides)
- [Edge Compute](#edge-compute)
- [Agent harnesses](#agent-harnesses): OpenClaw, Hermes
- [Compatibility and versioning](#compatibility-and-versioning)
- [Repository layout](#repository-layout)
- [Getting help](#getting-help)
- [Maintainers](#maintainers)
- [License](#license)

## Coding assistants

The coding-assistant plugins bundle Telnyx Agent Skills (messaging, voice, numbers, AI, IoT, WebRTC, Twilio migration, account management and more) so your assistant writes correct Telnyx code without relying on pre-training. Plugins are split by product area so you only load the skills your project uses: see ["Which plugin do I need?"](/plugins/README.md#which-plugin-do-i-need). For direct API access from the assistant, also add the hosted [MCP server](#model-context-protocol-mcp).

### Claude Code

**Step 1.** Add the Telnyx marketplace (one-time setup):

```bash
/plugin marketplace add team-telnyx/ai
```

**Step 2.** Install the plugins you need. Pick one or more:

```bash
/plugin install telnyx-developer-kit@telnyx  # Curated build workflow, hosted MCP access, and Twilio switching
/plugin install telnyx-messaging@telnyx  # SMS / MMS
/plugin install telnyx-voice@telnyx      # Voice API (call control, AMD, recording, etc.)
/plugin install telnyx-whatsapp@telnyx   # WhatsApp Business API
/plugin install telnyx-email@telnyx      # Email API
/plugin install telnyx-tts@telnyx        # Text-to-speech
/plugin install telnyx-stt@telnyx        # Speech-to-text
/plugin install telnyx-verify@telnyx     # Phone verification / 2FA
/plugin install telnyx-numbers@telnyx    # Number management, 10DLC, porting
/plugin install telnyx-webrtc@telnyx     # WebRTC and client SDKs
/plugin install telnyx-ai@telnyx         # AI inference, assistants, and Meeting Bot
/plugin install telnyx-platform@telnyx   # Account, fax, IoT, networking, SIP, storage, TeXML, OAuth, Twilio migration
```

Outside an interactive session, the same commands are `claude plugin marketplace add team-telnyx/ai` and `claude plugin install <plugin>@telnyx`.

### Cursor

This repo ships a Cursor plugin manifest ([`.cursor-plugin/marketplace.json`](/.cursor-plugin/marketplace.json)), but the Telnyx plugin is not listed in the Cursor Marketplace yet. Until it is, install skills with the [Skills CLI](#agent-skills):

```sh
npx skills add team-telnyx/ai --list                                          # browse skills
npx skills add team-telnyx/ai --skill telnyx-messaging-python --agent cursor
```

Add the Telnyx MCP server to your project's `.cursor/mcp.json`. Export `TELNYX_API_KEY` in the environment Cursor starts from, then start (or restart) Cursor; Cursor substitutes `${env:TELNYX_API_KEY}` when it connects. If the variable is unset, Cursor sends an empty `Bearer` token, the server answers `401` (error `10009`, "Authentication failed") to every request, and the `telnyx` server shows no tools. The Cursor plugin's [`mcp.json`](/providers/cursor/plugin/mcp.json) uses the same header, so the same requirement applies to it:

```json
{
  "mcpServers": {
    "telnyx": {
      "type": "http",
      "url": "https://api.telnyx.com/v2/mcp",
      "headers": {
        "Authorization": "Bearer ${env:TELNYX_API_KEY}"
      }
    }
  }
}
```

### Gemini CLI

```sh
gemini extensions install https://github.com/team-telnyx/ai
```

The installer asks for your Telnyx API key, stores it as a sensitive extension setting, and sends it as a Bearer token to the Telnyx MCP server. If you skipped that prompt, or installed the extension before it asked for a key, the server rejects every request until you set the key:

```sh
gemini extensions config telnyx
```

### OpenCode

Install the Telnyx plugin for [OpenCode](https://opencode.ai) to add Telnyx as a model provider with automatic auth and a TUI for managing hosted models.

```sh
# Local (current project only)
opencode plugin @telnyx/opencode

# Global (all projects)
opencode plugin -g @telnyx/opencode
```

See [`plugins/opencode/README.md`](/plugins/opencode/README.md) for full setup and configuration.

### Codex

Add the hosted MCP server. Codex reads the key from `TELNYX_API_KEY` when it connects:

```sh
codex mcp add telnyx --url https://api.telnyx.com/v2/mcp --bearer-token-env-var TELNYX_API_KEY
```

Then install the skills you need with the [Skills CLI](#agent-skills):

```sh
npx skills add team-telnyx/ai --list                                         # browse skills
npx skills add team-telnyx/ai --skill telnyx-messaging-python --agent codex
```

### Agent Plugins manifest (any compatible client)

The repo root also carries an [Agent Plugins](https://agent-plugins.org/specification) manifest, [`plugin.json`](/plugin.json) + [`mcp.json`](/mcp.json), so clients that speak that format can install the whole repo as one plugin: every `skills/*/SKILL.md` is bundled automatically and `mcp.json` declares the hosted Telnyx MCP server (`https://api.telnyx.com/v2/mcp`, Streamable HTTP).

**Authentication.** Agent Plugins v1 has no portable credential mechanism: the spec forbids embedding secrets in `headers`/`env` and leaves authorization to the client, so `mcp.json` ships no credentials. Discovery calls (`initialize`, `tools/list`, `resources/*`) work unauthenticated; `tools/call` requires `Authorization: Bearer <TELNYX_API_KEY>`. Supply the key through your client's own credential or header settings for the `telnyx` server, or, if your client cannot attach headers to plugin-provided servers, run the [`@telnyx/mcp`](/tools/mcp) proxy (`npx -y @telnyx/mcp --api-key=YOUR_TELNYX_API_KEY`), which adds the header for you.

## Model Context Protocol (MCP)

Telnyx hosts two remote MCP endpoints. Both publish OAuth protected-resource metadata, so MCP clients that support OAuth can sign in; `/v2/mcp` also accepts a Telnyx API key as `Authorization: Bearer <TELNYX_API_KEY>`. They differ in their tools:

- `https://api.telnyx.com/v2/mcp` is the general API server. Its tools search the Telnyx API reference, fetch an endpoint's schema, and call any API endpoint, plus a few MCP Apps UIs. Listing tools works without credentials; `tools/call` needs a Bearer API key or OAuth token. The Gemini CLI extension, the Agent Plugins `mcp.json`, the Cursor plugin, and the `@telnyx/mcp` proxy use it.
- `https://api.telnyx.com/v2/ai/mcp` is a hosted connector with a smaller set of named tools: docs search, account reads, and write tools for assistants, numbers, messages, and AI calls. The Claude Code `telnyx-developer-kit` and `telnyx-ai` plugins declare it.

For a client that only runs local (stdio) servers, run the proxy with npx:

```sh
npx -y @telnyx/mcp --api-key=YOUR_TELNYX_API_KEY
```

See [MCP](/tools/mcp) for more about the proxy.

### MCP Apps

[`tools/mcp-apps`](/tools/mcp-apps) contains app-layer MCP servers with MCP Apps UI resources for focused Telnyx workflows: Number Intelligence, Usage & Cost Explorer, and Voice Monitor. They are separate from the `@telnyx/mcp` proxy and are not published to npm; build them from source as described in their README.

## Agent Skills

Install individual skills for your coding assistant with the [Skills CLI](https://github.com/vercel-labs/skills):

```sh
npx skills add team-telnyx/ai --list                                   # list every skill
npx skills add team-telnyx/ai --skill <SKILL> --agent <AGENT>          # e.g. --skill telnyx-messaging-python --agent claude-code
```

Skills cover two areas: **building with Telnyx** (messaging, voice, numbers, AI inference, WebRTC, Twilio migration, and more) and **account management** (programmatic [signup](https://telnyx.com/agent-signup.md), plus funding an account via ACP, MPP, or x402 payments).

Skills are also published on telnyx.com for runtime discovery at [`/.well-known/agent-skills/index.json`](https://telnyx.com/.well-known/agent-skills/index.json).

> [!NOTE]
> See [Skills](/skills/README.md) for the full list of skills and per-agent install commands.

## Agent Toolkit

Integrate Telnyx APIs with popular agent frameworks through function calling, in [Python](/tools/python) and [TypeScript](/tools/typescript).

### Python

```sh
pip install telnyx-agent-toolkit
```

```python
from telnyx_agent_toolkit import TelnyxAgentToolkit

toolkit = TelnyxAgentToolkit(
    api_key="KEY_...",
    configuration={
        "actions": {
            "messaging": {"send_sms": True},
            "numbers": {"search_phone_numbers": True, "buy_phone_number": True}
        }
    }
)

tools = toolkit.get_openai_tools()
```

Works with OpenAI function calling, LangChain, and CrewAI; install the matching extra, for example `pip install "telnyx-agent-toolkit[langchain]"`. See the [Python docs](/tools/python) for full usage and [examples](/tools/python/examples).

### TypeScript

```sh
npm install @telnyx/agent-toolkit
```

```typescript
import { TelnyxAgentToolkit } from "@telnyx/agent-toolkit";

const toolkit = new TelnyxAgentToolkit(process.env.TELNYX_API_KEY!, {
  configuration: {
    actions: {
      messaging: { send_sms: true },
      numbers: { search_phone_numbers: true, buy_phone_number: true },
    },
  },
});

const tools = toolkit.getOpenAITools();
```

The package is ESM only: `require()` fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`, so set `"type": "module"` in your `package.json` or use an `.mjs`/`.mts` file. `getLangChainTools()` and `getVercelAITools()` need their framework installed alongside the toolkit (`@langchain/core`, or `ai` and `zod`). See the [TypeScript docs](/tools/typescript) for the tested versions and full usage.

## Agent CLI

Composite commands that reduce multi-step Telnyx workflows to a single command. Built for AI agents and developers who want to provision infrastructure without orchestrating multiple API calls.

```sh
npm install -g @telnyx/agent-cli
telnyx-agent setup-sms        # Buy number + create messaging profile + assign
telnyx-agent setup-voice       # Create SIP connection + buy number + assign
telnyx-agent setup-ai          # Create AI assistant + buy number + wire together
telnyx-agent setup-porting     # Check portability + create porting order + submit
telnyx-agent status            # Account health overview
```

Every command supports `--json` for machine-readable output. See [Agent CLI](/cli) for every command and for installing with npm 12 and later.

## Migration Planner

Plan a migration from Twilio, Bandwidth, Plivo, SignalWire, Vonage, Sinch, Vapi or ElevenLabs, or a mix of them. `telnyx-migrate` scans your codebase locally (server code in any of the languages Telnyx has SDKs for, plus web and mobile apps), your coding agent classifies each communications flow, and the CLI generates a task-by-task prompt for that agent, a migration guide for your team and a shareable cost report. Your code never leaves your machine.

```sh
npx @telnyx/migrate scan                       # find provider usage, write the classify prompt
npx @telnyx/migrate plan                       # build AGENT_PROMPT.md, MIGRATION_GUIDE.md and MIGRATION_REPORT.html
npx @telnyx/migrate usage --from twilio <file> # optional: real volumes from a Twilio usage export
```

See [Migration Planner](/migration) and the [`telnyx-migration` skill](/skills/telnyx-migration/SKILL.md).

## Guides

Curl-first operational guides for common Telnyx workflows: SMS messaging, voice call control, AI assistants, phone numbers, porting, verification, webhooks, 10DLC registration, WireGuard networking, ACP, MPP, and x402 account payments, and Edge Compute handoff patterns.

See [Guides](/guides) for the full list.

## Edge Compute

Use this repo for agent workflows against Telnyx Edge Compute: the [Agent CLI](/cli) ships `edge-doctor` (readiness checks), `setup-edge-mcp`, and `setup-edge-webhook` for wiring a deployed function into MCP and webhook flows. The [Edge Compute guide](/guides/edge-compute.md) walks through the full workflow, from auth to a live endpoint.

To create, deploy, and manage the functions themselves (secrets, bindings, lifecycle), use the `telnyx-edge` CLI from [`team-telnyx/edge-compute`](https://github.com/team-telnyx/edge-compute). For agent flows, prefer API-key auth (`telnyx-edge auth api-key set <key>`).

## Agent harnesses

Telnyx provider plugins for the OpenClaw and Hermes agent harnesses live in their own repositories.

**OpenClaw**

| Name | Description | Link |
| --- | --- | --- |
| Voice Call | Telnyx-first Voice Call provider plugin for OpenClaw realtime voice agents | [Repository](https://github.com/team-telnyx/telnyx-openclaw-voice-call) |
| Text-to-Speech | Telnyx TTS speech provider for OpenClaw: carrier-grade voice synthesis | [Repository](https://github.com/team-telnyx/telnyx-openclaw-tts) |
| Speech-to-Text | Telnyx STT provider for OpenClaw audio transcription | [Repository](https://github.com/team-telnyx/telnyx-openclaw-stt) |
| Embeddings | Telnyx embedding provider for OpenClaw memory search | [Repository](https://github.com/team-telnyx/telnyx-openclaw-embeddings) |
| Intelligence | Telnyx AI text-inference provider plugin for OpenClaw | [Repository](https://github.com/team-telnyx/telnyx-openclaw-intelligence) |
| SMS Channel | OpenClaw channel plugin for SMS/MMS via Telnyx Messaging API | [Repository](https://github.com/team-telnyx/telnyx-openclaw-sms-channel) |

**Hermes**

| Name | Description | Link |
| --- | --- | --- |
| Intelligence | Telnyx AI text-inference provider plugin for Hermes | [Repository](https://github.com/team-telnyx/telnyx-hermes-intelligence) |
| Text-to-Speech | Telnyx TTS speech-provider plugin for Hermes: WebSocket streaming, NaturalHD, and KokoroTTS voices | [Repository](https://github.com/team-telnyx/telnyx-hermes-tts) |
| Speech-to-Text | Telnyx STT transcription-provider plugin for Hermes: streaming speech recognition | [Repository](https://github.com/team-telnyx/telnyx-hermes-stt) |
| SMS | Telnyx SMS/MMS platform adapter for Hermes Agent | [Repository](https://github.com/team-telnyx/telnyx-hermes-sms) |

## Compatibility and versioning

Each package is versioned and released on its own, except the agent toolkits: one `agent-toolkit-vX.Y.Z` tag publishes the npm and PyPI toolkits at the same version. Minimum runtimes, from each package's manifest:

| Package | Registry | Requires |
| --- | --- | --- |
| [`@telnyx/agent-cli`](/cli) | npm | Node.js 18 or later |
| [`@telnyx/mcp`](/tools/mcp) | npm | Node.js 18 or later |
| [`@telnyx/migrate`](/migration) | npm | Node.js 20 or later |
| [`@telnyx/agent-toolkit`](/tools/typescript) | npm | Node.js 20.20.2 or later |
| [`telnyx-agent-toolkit`](/tools/python) | PyPI | Python 3.11 or later |
| [`@telnyx/opencode`](/plugins/opencode) | npm | Runs inside OpenCode; declares no Node.js minimum |

All packages are on `0.x` versions. Under semantic versioning for `0.x`, a **minor** release (`0.5.0` → `0.6.0`) may include breaking changes, and a **patch** release (`0.6.0` → `0.6.1`) does not. Pin a minor range (for example `~0.6.0` on npm, or `~=0.4.0` on PyPI) if you need stability. Breaking changes are called out in each package's CHANGELOG: see the CHANGELOG for [`@telnyx/agent-cli`](/cli/CHANGELOG.md), the [TypeScript toolkit](/tools/typescript/CHANGELOG.md), the [Python toolkit](/tools/python/CHANGELOG.md) and [`@telnyx/opencode`](/plugins/opencode/CHANGELOG.md), or the [GitHub Release](https://github.com/team-telnyx/ai/releases) for each tag. Security fixes go into the latest minor of each package ([SECURITY.md](/.github/SECURITY.md)).

Releases are tagged per package (`agent-cli-vX.Y.Z`, `agent-toolkit-vX.Y.Z`, `mcp-vX.Y.Z`, `opencode-vX.Y.Z`, `migrate-vX.Y.Z`); see [RELEASING.md](/.github/RELEASING.md). Skills, plugins and guides are not versioned separately: they track `main`.

## Repository layout

| Path | What's there |
| --- | --- |
| [`skills/`](/skills) | Canonical Agent Skills (`SKILL.md` files) |
| [`providers/`](/providers) | Claude Code and Cursor plugin packaging, generated from `skills/` |
| [`plugins/opencode/`](/plugins/opencode) | OpenCode plugin |
| [`tools/python/`](/tools/python), [`tools/typescript/`](/tools/typescript) | Agent toolkits |
| [`tools/mcp/`](/tools/mcp), [`tools/mcp-apps/`](/tools/mcp-apps) | Local MCP proxy and MCP Apps servers |
| [`cli/`](/cli) | Agent CLI |
| [`migration/`](/migration) | Migration Planner |
| [`guides/`](/guides) | Curl-first operational guides |
| [`submission/`](submission/telnyx-developer-kit/connector-contract.json) | Reviewer-facing Telnyx Developer Kit handoff material (an earlier connector contract, kept for reference and not enforced at runtime); not part of the distributable plugin |

## Getting help

- **Bug or feature request in these tools:** [open an issue](https://github.com/team-telnyx/ai/issues/new/choose).
- **Question about using these tools, or an idea to discuss first:** [GitHub Discussions](https://github.com/team-telnyx/ai/discussions).
- **Your Telnyx account, billing or API integration:** [Telnyx support](https://support.telnyx.com).
- **Security vulnerability:** report it privately as described in [SECURITY.md](/.github/SECURITY.md).

See [SUPPORT.md](/.github/SUPPORT.md) for details, and [CONTRIBUTING.md](/.github/CONTRIBUTING.md) to contribute.

## Maintainers

Maintained by Telnyx: [@aisling404](https://github.com/aisling404), [@Oliver-Zimmerman](https://github.com/Oliver-Zimmerman), [@aaronjo-Telnyx](https://github.com/aaronjo-Telnyx), and [@gbattistel](https://github.com/gbattistel) (see [CODEOWNERS](/.github/CODEOWNERS)).

## License

[MIT](LICENSE)
