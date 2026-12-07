# Vapi research notes

Verified on 2026-12-07. Files: `detection.yaml`, `assistants.yaml`, `tools.yaml`, `calls.yaml`, `platform.yaml`.

## Method

- **Vapi.** I downloaded the live OpenAPI spec (`https://api.vapi.ai/api-json`, 1149 schemas, 76 paths) and read schemas field by field with `jq`. Schema names checked: `CreateAssistantDTO`, model, voice and transcriber unions, every tool DTO, `TransferPlan`, `Server`, `ArtifactPlan`, `AnalysisPlan`, start and stop speaking plans, hooks, `CreateCallDTO`, phone-number DTOs, and credential auth plans. Prose docs filled in behaviour.
- **Telnyx.** I read the create-assistant API reference in full, plus the consolidated OpenAPI (`raw.githubusercontent.com/team-telnyx/openapi/master/openapi/spec3.json`) for `TelephonySettings`, tool schemas, `TranscriptionEndpointingPlan` and `/texml/ai_calls`. I also used the webhook-events catalog (`developers.telnyx.com/data/webhook-events.json`).
- **Registries.** Package names were checked against npm, PyPI, RubyGems, NuGet, pub.dev, Maven Central and the Go proxy.
- **Links.** Every docs URL cited in the YAML returned HTTP 200 on 2026-12-07.

## Sources opened

Vapi:
- https://api.vapi.ai/api-json (OpenAPI, primary source for field names and defaults)
- https://docs.vapi.ai/api-reference/assistants/create
- https://docs.vapi.ai/server-url/events
- https://docs.vapi.ai/server-url/server-authentication
- https://docs.vapi.ai/sdks
- https://docs.vapi.ai/assistants/dynamic-variables
- https://docs.vapi.ai/squads
- https://docs.vapi.ai/workflows/quickstart
- https://docs.vapi.ai/calls/call-features
- https://docs.vapi.ai/calls/call-dynamic-transfers
- https://docs.vapi.ai/free-telephony
- https://docs.vapi.ai/llms.txt and section indexes

Telnyx:
- https://developers.telnyx.com/api-reference/assistants/create-an-assistant
- https://developers.telnyx.com/api-reference/assistants/import-assistants-from-external-provider
- https://developers.telnyx.com/docs/inference/ai-assistants/importing
- https://developers.telnyx.com/docs/inference/ai-assistants/choosing-models
- https://developers.telnyx.com/docs/inference/ai-assistants/custom-llm
- https://developers.telnyx.com/docs/inference/ai-assistants/dynamic-variables
- https://developers.telnyx.com/docs/inference/ai-assistants/scheduled-events
- https://developers.telnyx.com/docs/inference/ai-assistants/agent-handoff
- https://developers.telnyx.com/docs/inference/ai-assistants/workflows
- https://developers.telnyx.com/docs/inference/ai-assistants/tools-library
- https://developers.telnyx.com/docs/inference/ai-assistants/async-tools
- https://developers.telnyx.com/docs/inference/ai-insights/insight-groups
- https://developers.telnyx.com/docs/voice/tts/voices/alternative-providers
- https://developers.telnyx.com/docs/development/api-fundamentals/webhooks/receiving-webhooks
- https://developers.telnyx.com/development/llms/ai-assistants-llms-txt

Local skills:
- `skills/telnyx-import-vapi`
- `skills/telnyx-ai-assistants-curl` (and its `references/api-details.md`)
- `skills/telnyx-ai-outbound-voice-python`
- `skills/telnyx-voice-gather-ruby` (`ai_assistant_start`)
- `skills/telnyx-texml-ruby` (`/texml/ai_calls`)
- `skills/telnyx-import-retell`
- `skills/telnyx-import-elevenlabs`

## What the Telnyx import covers

The import endpoint is `POST /v2/ai/assistants/import` with `{provider: "vapi", api_key_ref, import_ids?}`. The Vapi key must first be stored as a Telnyx integration secret. Re-running the import overwrites the earlier copies. Each imported assistant carries `import_metadata.{import_provider, import_id}`. Trial accounts can hold only one assistant.

| Area | Import | Source |
|---|---|---|
| Instructions, greeting | carried as-is | guide + skill |
| Voice | Vapi voices carried; others fall back to Telnyx hosted TTS | guide |
| LLM | **not carried**; defaults to Telnyx flagship hosted model | guide |
| Dynamic variables | references and defaults carried **unchanged** (no syntax translation) | guide + skill |
| Tools | hangup, transfer, webhook carried; other types not mentioned | guide + skill |
| MCP servers | carried | guide + skill |
| Analysis (summary, structured data, success) | carried into `insight_settings` | guide + skill |
| Data retention | carried if disabled in Vapi | guide |
| Secrets | placeholders only; re-enter values | guide + skill |
| Knowledge bases | **conflict**: guide says Vapi-hosted files are imported with a retrieval tool; skill says not imported | guide vs skill |
| Squads, workflows, phone numbers, transcriber, turn-taking, recording, voicemail, background sound, max duration | not documented, so treat as rebuild by hand | n/a |

**Plan rule.** Run the import first for assistants, tools and analysis. Then rebuild or patch by hand:

- LLM choice
- voice, when it isn't a Vapi voice
- system-variable renames
- transcriber
- interruption, silence and time-limit settings
- background sound
- recording format
- voicemail
- squads, as handoff tools
- phone numbers
- webhook handlers

## Notable findings

1. **Webhook handlers must be rewritten, not just re-pointed.** Vapi sends one server URL a `{message: {type: "tool-calls", toolCallList}}` envelope and expects `{results: [{toolCallId, result}]}`. Telnyx webhook tools POST a flat argument body to a per-tool URL. Vapi's `end-of-call-report` splits into `call.conversation.ended`, insight webhooks (`conversation_insight_result`) and recording callbacks.
2. **Several defaults differ.** The agent must set these explicitly to keep behaviour:
   - max duration: 600 s on Vapi, 1800 s on Telnyx
   - background sound: `office` on Vapi phone calls, `silence` on Telnyx
   - recording format: `wav;l16` on Vapi, `mp3` on Telnyx
   - tool timeout: 20 s on Vapi, 5 s on Telnyx
   - Deepgram Flux `eotThreshold`: 0.7 on Vapi, 0.8 on Telnyx
3. **Telnyx allows one tool instance per type** except function, webhook and client_side_tool. Several Vapi `transferCall` tools must merge into one Telnyx `transfer` tool with many `targets`. Telnyx `transfer.from` is required and set per tool, whereas Vapi sets `callerId` per destination.
4. **Voicemail is an AMD setting on the outbound dial.** Assistant `voicemail_detection` only applies when AMD is enabled on the dial, for example `MachineDetection=Enable` on `/texml/ai_calls`.
5. **Time limits.** On Call Control, Telnyx `time_limit_secs` and `user_idle_timeout_secs` stop the assistant without hanging up. On TeXML the call ends.
6. **Vapi Workflows were retired on 2026-08-18**, with Squads named as the replacement. The `/workflow` path is gone from the public OpenAPI. `endCallFunctionEnabled`, `silenceTimeoutSeconds` (on assistants) and `dialKeypadFunctionEnabled` are also gone from the current spec, but legacy configs may still contain them, so they are kept as detection markers.
7. **Phone numbers.** Free Vapi numbers can't be ported out; they are US-only and inbound-only. Numbers that use Vapi's `provider: telnyx` already live in the customer's Telnyx account, so only the connection needs re-pointing. That is a quick win worth detecting via `GET /phone-number`.
8. **Detection pitfalls.**
   - Java `ai.vapi:server-sdk` is not on Maven Central. VMware's `com.vmware.vapi` packages are unrelated; the Java regex avoids them.
   - The Flutter package is `vapi` on pub.dev, though the docs call it `vapi_flutter`.
   - `@vapi-ai/client-sdk-react`, `@vapi-ai/cli` and `@vapi-ai/mcp-server` exist on npm but are not on the SDK page.
   - The HMAC header defaults (`x-signature`, `x-timestamp`) are too generic for `webhook_headers`.
9. The Vapi `llms.txt` pages contain instructions aimed at AI agents (connect to their MCP server). I treated them as page content and did not act on them.

## Gaps by severity

| Severity | Gap |
|---|---|
| blocker | Free Vapi numbers can't be ported; the customer must accept new numbers |
| blocker (until confirmed) | No HIPAA-mode flag on Telnyx assistants; BAA coverage unconfirmed |
| workaround | LLM, voice and STT providers Telnyx doesn't host or document (Anthropic via Vapi, Cartesia, PlayHT, Deepgram TTS, OpenAI TTS, Rime?, Gladia, Google STT) |
| workaround | `assistant-request` (choose the assistant per call). Use Call Control `ai_assistant_start` |
| workaround | Tool-call envelope and single dispatcher URL; signed or OAuth tool requests |
| workaround | `transfer-destination-request`, `handoff-destination-request`, `knowledge-base-request` |
| workaround | Squads → handoff tools (no context engineering); transient per-call assistants and overrides |
| workaround | Built-in variables and Liquid logic copied unchanged by the import |
| workaround | Live control (`say`, mute, handoff), live listen audio, batch calls and campaigns, recording upload to S3/GCS |
| cosmetic | `endCallPhrases`, `endCallMessage`, hook messages, barge-in phrase lists, temperature and maxTokens, per-result spoken messages |

## Open questions (top)

1. Which third-party LLM ids work with `model` + `llm_api_key_ref`? The docs list only GLM models.
2. Knowledge-base import: the guide and the skill disagree.
3. Does the import translate ElevenLabs voice ids and the transcriber, timing, voicemail and background settings?
4. How does Telnyx use a sync webhook tool's response, and are tool requests signed?
5. Telnyx HIPAA/BAA scope for AI Assistants.
6. Which id joins `call.conversation.ended`, insight results and recordings?
7. Can media streaming or `websocket_settings` replace Vapi `monitor.listenUrl` audio?
8. `voice_settings.background_audio` wire shape, `keyterm` delimiter, and the `disable_greeting_interruption` default.

The per-file `open_questions` lists hold the full set.

## Carry-over to Retell and ElevenLabs Agents

Both have Telnyx import skills (`telnyx-import-retell`, `telnyx-import-elevenlabs`) with the **same coverage table** as Vapi:

- carried: instructions, greeting, voice, dynamic variables, hangup/transfer/webhook tools, MCP, analysis to `insight_settings`, data retention
- not carried: knowledge bases (per the skills)
- placeholders only: secrets

That means most of this structure carries over directly:

- **Reusable almost unchanged.** Most of the Telnyx side: every `telnyx:` target, the import coverage section, default-difference warnings, voicemail-is-AMD, the one-tool-per-type rule, the insights split, Ed25519 webhook security, outbound via `/texml/ai_calls` or scheduled events, and the phone-number section.
- **Must be redone per vendor.** The competitor field names and defaults, detection (packages, env vars, hosts, webhook signature headers), and the webhook payload mapping.
- **Retell.** The Retell skill says single-prompt and multi-prompt agents both import. The Telnyx importing guide describes workflow and conversation-flow import only for ElevenLabs and Retell, so Retell multi-prompt or conversation-flow agents may land in `conversation_flow`. That would be better coverage than Vapi Squads get. Retell's own field names, SDK packages and webhook signature scheme were not researched here.
- **ElevenLabs Agents.** The voice is usually ElevenLabs already, so voice migration is the easy part (`elevenlabs.<Model>.<VoiceId>` + `api_key_ref`). The same importing guide covers ElevenLabs workflow import. ElevenLabs SDK packages, agent JSON fields and webhook (HMAC) details were not researched here.
- **Estimate.** Roughly 60–70% of the Telnyx-side content and the file layout carry over. Detection and competitor-side parameter rows need fresh research. Suggested next step: one `agents.yaml` per vendor plus `detection.yaml`, reusing `tools.yaml` and `platform.yaml` as templates.
