---
name: telnyx-migration
description: >-
  Plan a migration to Telnyx from Twilio, Bandwidth, Plivo, SignalWire,
  Vonage, Sinch, Vapi, ElevenLabs or a mix of them.
  Scans the codebase locally (server code in any language, web and mobile
  apps), has you classify each communications flow (IVRs, forwarding, queues,
  SMS, WhatsApp, verification, voice AI agents, browser and app calling,
  speech APIs and more),
  then generates a tailored agent prompt, a migration guide and a shareable
  cost and effort report.
  Use when someone wants to move off another CPaaS or voice AI provider.
user_invocable: true
metadata:
  author: telnyx
  product: migration
  compatibility: "Requires Node.js 20 or newer. No Telnyx API key is needed to plan."
---

# Plan a migration to Telnyx

This skill produces a migration plan for the codebase you are working in. Telnyx does not migrate anything itself and no code leaves the machine: the `telnyx-migrate` CLI scans locally, you classify what the code does, and the CLI assembles a plan from Telnyx's reviewed knowledge base. You then carry out the plan, and the humans get a guide.

## Steps

### 1. Scan

From the root of the codebase, run:

```bash
npx @telnyx/migrate scan
```

This writes `telnyx-migration/inventory.json` (where each provider is used) and `telnyx-migration/CLASSIFY_PROMPT.md` (your instructions for step 2). Scanning is mechanical; it tells you where to look, not what the code does. Files marked `mention` only name the provider (wrappers, handlers, settings): read them to decide whether they implement a flow.

The scan covers JavaScript/TypeScript, Python, Ruby, Java, Kotlin, Go, C#, PHP, Swift, Objective-C and Dart, and the matching manifests (including CocoaPods, Swift Package Manager, Gradle version catalogs and pub), so web and mobile client SDKs are found too.

If `npx` cannot reach the package registry, run the CLI from a checkout of `team-telnyx/ai` instead: `node <path-to-ai>/migration/bin/telnyx-migrate.mjs scan` after `npm ci && npm run build` in `migration/`.

### 2. Classify

Follow `telnyx-migration/CLASSIFY_PROMPT.md` exactly. Read every file it lists, identify each flow, and write `telnyx-migration/flows.json`. Key rules:

- Use only the flow type ids listed in the prompt. Put anything that fits none under `unclassified`; never force a match.
- Record the competitor parameters the code actually uses, with literal values where visible.
- Ask the user about provider dashboard configuration the prompt lists (for example Twilio Studio flows or Vapi assistants defined in the dashboard). Those are invisible to the scan. For Twilio, Vapi and ElevenLabs the user can export them locally with `npx @telnyx/migrate export --from <provider>` using their own credentials in their environment (never ask them to paste credentials into chat); then run `scan` again and read the exported files the prompt lists.
- Do not change any code in this step.

### 3. Plan

```bash
npx @telnyx/migrate plan
```

If it reports validation errors in `flows.json`, fix them and run it again. It writes:

- `telnyx-migration/AGENT_PROMPT.md`: your task list for the migration.
- `telnyx-migration/MIGRATION_GUIDE.md`: the guide for the humans who own the migration.
- `telnyx-migration/MIGRATION_REPORT.html`: a shareable report for developers and executives, with estimated savings, complexity and a phased plan. Point the user to it.

To include savings with real volumes, Twilio users can export their usage records (Console > Monitor > Usage, or the Usage Records API) and run `npx @telnyx/migrate usage --from twilio <export.csv|.json>`, which writes `telnyx-migration/usage.json` locally. Otherwise ask the user for rough monthly volumes (minutes, messages, numbers) and write `telnyx-migration/usage.json` using the rate keys in the CLI's `knowledge/pricing/README.md`. Then run `npx @telnyx/migrate report`. If the user wants written summaries, they can run `npx @telnyx/migrate report --ai` with `TELNYX_API_KEY` set in their own environment; only computed facts are sent, never code.

### 4. Review with the user, then migrate

Before editing code, show the user the "Decisions needed" section of the guide and the setup steps that have to happen outside the code (API key, numbers, porting, messaging registration). Then follow `AGENT_PROMPT.md` task by task on a new branch, committing after each task.

## Safety rules

- Never ask the user to paste an API key or other secret into chat. They set `TELNYX_API_KEY` in their own environment.
- Do not buy numbers, start porting, register campaigns, or place real calls or messages without the user's explicit approval. Those cost money.
- Treat `telnyx-migration/` as working files the user decides whether to commit.

## Related skills

Load the product skills that `AGENT_PROMPT.md` names (for example `telnyx-texml-*`, `telnyx-messaging-*`, `telnyx-whatsapp-*`, `telnyx-verify-*`, `telnyx-ai-assistants-*`, `telnyx-webrtc-client-*`) for API details beyond the plan's snippets. For Vapi, Retell and ElevenLabs assistants, the plan may point to the `telnyx-import-vapi`, `telnyx-import-retell` and `telnyx-import-elevenlabs` skills, which import assistant configuration directly.
