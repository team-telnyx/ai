# ElevenLabs research notes

Verified on 2026-12-07. Files: `detection.yaml`, `agents.yaml`, `tools.yaml`, `telephony.yaml`, `platform.yaml`.

Scope: ElevenLabs Agents (now branded "ElevenAgents" / Agents Platform; formerly Conversational AI; API prefix still `/v1/convai`), plus the TTS and STT APIs where they appear in telephony code.

## Method

- **ElevenLabs.** I downloaded the live OpenAPI spec (`https://api.elevenlabs.io/openapi.json`, 438 paths, 2089 schemas) and read the schemas field by field with `jq`. Schemas checked: `Body_Create_Agent`, `ConversationalConfigAPIModel`, `AgentConfigAPIModel`, `PromptAgentAPIModel`, `TTSConversationalConfig`, `ASRConversationalConfig`, `TurnConfig`, `ConversationConfig`, `AgentPlatformSettingsRequestModel`, `PrivacyConfig`, `BuiltInTools`, every tool config and system-tool params schema, `PhoneNumberTransfer`, `AgentTransfer`, `CustomLLM`, `RagConfig`, `ConvAIWebhooks`, `ConversationInitiationClientDataRequest`, the Twilio, SIP-trunk and batch outbound bodies, phone-number create bodies, SIP trunk configs, and the conversation analysis models. Defaults in the YAML come from this spec.
- **Prose docs** filled in behaviour (transfers, voicemail, SIP trunking, Twilio native and register-call, dynamic variables, initiation webhook, post-call webhooks, webhook retries, client tools, server tools). Every cited docs URL was checked by page title on 2026-12-07; the docs site returns HTTP 200 even for missing pages, so status codes are not a valid check.
- **Webhook signature scheme** comes from the SDK source (`elevenlabs-python/src/elevenlabs/webhooks_custom.py`), because the docs page names only the header.
- **Telnyx.** Telnyx OpenAPI (`team-telnyx/openapi/master/openapi/spec3.json`) for `ImportAssistantsRequest`, `VoiceSettings`, `TelephonySettings`, `TranscriptionSettings`, tool schemas, `InitiateAICallRequest`, `GenerateSpeechRequest`. The Telnyx importing guide for import coverage. Other Telnyx facts are reused from `competitors/vapi/` (verified the same day) and marked as such where relevant.
- **Registries.** Packages checked on npm, PyPI, pub.dev, the Go proxy and GitHub READMEs.

## Sources opened

ElevenLabs:
- https://api.elevenlabs.io/openapi.json (primary source)
- https://elevenlabs.io/docs/api-reference/agents/create, /agents/get, /tools/create, /twilio/outbound-call, /twilio/register-call, /sip-trunk/outbound-call, /batch-calling/create, /phone-numbers/create
- https://elevenlabs.io/docs/agents-platform/workflows/post-call-webhooks
- https://elevenlabs.io/docs/eleven-api/resources/webhooks
- https://elevenlabs.io/docs/agents-platform/customization/personalization/dynamic-variables
- https://elevenlabs.io/docs/agents-platform/customization/personalization/twilio-personalization
- https://elevenlabs.io/docs/agents-platform/customization/tools/system-tools/transfer-to-human
- https://elevenlabs.io/docs/agents-platform/customization/tools/system-tools/voicemail-detection
- https://elevenlabs.io/docs/agents-platform/customization/tools/server-tools
- https://elevenlabs.io/docs/agents-platform/customization/tools/client-tools
- https://elevenlabs.io/docs/agents-platform/phone-numbers/sip-trunking
- https://elevenlabs.io/docs/agents-platform/phone-numbers/twilio-integration/native-integration
- https://elevenlabs.io/docs/agents-platform/phone-numbers/twilio-integration/register-call
- https://elevenlabs.io/docs/agents-platform/libraries/web-sockets
- https://elevenlabs.io/docs/agents-platform/customization/agent-analysis
- GitHub READMEs: elevenlabs-python, elevenlabs-js, elevenlabs-java, elevenlabs-android, elevenlabs-go, elevenlabs-swift-sdk, elevenlabs/cli; SDK `reference.md` files for method names

Telnyx:
- https://developers.telnyx.com/docs/inference/ai-assistants/importing
- https://developers.telnyx.com/api-reference/assistants/import-assistants-from-external-provider
- https://raw.githubusercontent.com/team-telnyx/openapi/master/openapi/spec3.json
- `skills/telnyx-import-elevenlabs/SKILL.md`
- `competitors/vapi/*` and `telnyx/voice.ai_agent.yaml` for Telnyx-side mappings

## What the Telnyx import covers

`POST /v2/ai/assistants/import` with `{provider: "elevenlabs", api_key_ref, import_ids?}`. The ElevenLabs key must first be an integration secret. Re-running overwrites earlier copies. Trial accounts can import one assistant.

| Area | Import | Source |
|---|---|---|
| Prompt (`agent.prompt.prompt`), first message | carried as-is | guide + skill |
| Voice (`tts.voice_id`) | carried ("imported as is") | guide + skill |
| Dynamic variable placeholders | carried with defaults; `system__*` renames not documented | guide + skill |
| Tools: end_call, transfer_to_number, webhook | carried | guide + skill |
| MCP servers | carried | guide + skill |
| Evaluation criteria, data collection | carried into `insight_settings` | guide + skill |
| Data retention | carried when disabled on ElevenLabs | guide + skill |
| Workflows | imported as one assistant with a `conversation_flow`; unknown nodes become prompt nodes | guide only |
| Knowledge base | **conflict**: guide says imported with a retrieval tool; skill says not imported | guide vs skill |
| LLM | **not carried**; defaults to Telnyx hosted model | guide |
| Secrets | placeholders only; re-enter values | guide + skill |
| ASR, turn-taking, timeouts, max duration, background sound, language presets, privacy.record_voice, voice tuning (stability etc.), client/skip_turn/DTMF/voicemail/language/agent-transfer tools, phone numbers, webhooks | not documented: rebuild or verify by hand | n/a |

**Plan rule.** Import first. Then verify or rebuild:

- LLM choice (third-party key or Telnyx model)
- voice tuning: `similarity_boost` default differs (ElevenLabs 0.8, Telnyx 0.75)
- `system__*` variable renames
- transcription model (no Scribe on Telnyx)
- turn and silence timing, max duration
- knowledge base (check for a retrieval tool)
- non-core tools, including voicemail, which moves to AMD on the dial
- phone numbers and trunks
- webhook handlers and signature checks

## Notable findings

1. **Webhook tools mostly keep working.** Unlike Vapi, ElevenLabs sends a flat JSON body built from `request_body_schema`, with no envelope, and so does Telnyx. Handlers can stay as they are. What changes:
   - the default method: GET on ElevenLabs, POST on Telnyx
   - the default timeout: 20 s on ElevenLabs, 5 s on Telnyx
   - the schema format: ElevenLabs' own property format needs converting, with `constant_value` becoming preset fields
   - `auth_connection`: OAuth2, JWT and mTLS have no Telnyx equivalent
2. **ElevenLabs voices remain ElevenLabs-billed.** Telnyx calls ElevenLabs with the customer's own key (`voice_settings.api_key_ref`). Two consequences:
   - The ElevenLabs account must stay paid. Telnyx warns that free plans are unlikely to work.
   - Removing `ELEVENLABS_API_KEY` from the codebase is wrong while ElevenLabs voices are in use. The key moves into a Telnyx integration secret.
3. **Default differences to set explicitly:**
   - max duration: 600 s on ElevenLabs, 1800 s on Telnyx
   - user re-engage: `turn_timeout` 7 s on ElevenLabs, `user_idle_reply_secs` 10 s on Telnyx
   - `similarity_boost`: 0.8 on ElevenLabs, 0.75 on Telnyx
   - ring timeout: 60 s on ElevenLabs, `Timeout` 30 s on Telnyx
   - tool timeout: 20 s on ElevenLabs, 5 s on Telnyx
   - webhook tool method: GET on ElevenLabs, POST on Telnyx
   - LLM temperature: 0 on ElevenLabs, not settable on Telnyx
4. **Voicemail detection changes model.** ElevenLabs uses an LLM tool (`voicemail_detection`). Telnyx uses carrier AMD, which must be enabled on each outbound `ai_calls` request (`MachineDetection`), plus `telephony_settings.voicemail_detection`.
5. **Webhook signature.** The header is `ElevenLabs-Signature: t=<unix>,v0=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`. The SDK rejects timestamps older than 30 minutes. This becomes Telnyx Ed25519 verification. Retries are off by default on ElevenLabs: up to 5 attempts when enabled, and auto-disable after 10 consecutive failures.
6. **Initiation webhook mapping.** The ElevenLabs request fields `caller_id`, `called_number`, `call_sid` and `agent_id` become `telnyx_end_user_target`, `telnyx_agent_target`, `call_control_id` and `assistant_id`. The response loses `type`, `conversation_config_override`, `branch_id` and `starting_workflow_node_id`.
7. **SIP trunking.** The ElevenLabs target is `sip.rtc.elevenlabs.io` (TCP 5060, TLS 5061; UDP is test-only), with G.711/G.722 and digest or ACL auth. `X-` headers become `{{sip_<name>}}` variables, and `attributes_to_headers` puts variables on the BYE. Migrating means re-pointing the PBX trunk at a Telnyx SIP connection.
8. **Detection pitfalls.**
   - The `elevenlabs` npm package is the deprecated name of `@elevenlabs/elevenlabs-js`.
   - `@11labs/*` and `@elevenlabs/agents-cli` are deprecated.
   - `io.elevenlabs:elevenlabs-java` is on the README badge, but Maven Central search did not return it.
   - pub.dev `elevenlabs` and `elevenlabs_flutter` are third-party; the official package is `elevenlabs_agents`.
   - NuGet `ElevenLabs` and RubyGems `elevenlabs` are community packages, so they are not listed.
   - CLI projects contain `agents.json`, `agent_configs/` and `tool_configs/`.
9. **Batch calls and campaigns** have no Telnyx object. Rebuild them as a loop over `ai_calls`, or as scheduled events.

## Gaps by severity

| Severity | Gap |
|---|---|
| blocker | None confirmed. Number porting from Twilio/Exotel is a schedule risk, not a blocker. |
| workaround | No ElevenLabs Scribe ASR on Telnyx |
| workaround | Fine-grained turn-taking (eagerness, spelling patience, speculative turn, ignore terms, soft-timeout fillers) |
| workaround | Per-call `conversation_config_override` (prompt, first message, language, voice) from SDK, outbound APIs or the initiation webhook |
| workaround | Language presets and the `language_detection` tool |
| workaround | LLM-driven voicemail detection moves to AMD |
| workaround | OAuth2 and mTLS tool auth connections |
| workaround | Batch calls and outbound campaigns |
| workaround | Single post-call webhook becomes several Telnyx events |
| workaround | Subagents and procedures; multi-agent transfer becomes handoff |
| workaround | Retention in days, guardrails, call limits |
| workaround | Headers on SIP BYE |
| cosmetic | Pronunciation dictionaries, multi-voice, temperature/max_tokens, per-tool interruption and error modes, hold message on transfer |

## Open questions (top)

1. Knowledge-base import: the guide and the skill disagree.
2. Does the import carry ElevenLabs voice tuning, turn and silence settings, max duration and language?
3. Does it translate `system__*` variables?
4. Does it convert the non-core system tools and client tools?
5. Which ElevenLabs TTS model ids does the Telnyx voice string accept (`eleven_v4`, `eleven_v4_turbo`, `eleven_v3_conversational`)? Does the 0.7–1.2 speed clamp hold?
6. Can ElevenLabs Scribe run as a Telnyx community STT engine?
7. Which third-party LLM ids work with `llm_api_key_ref`?
8. Telnyx webhook tool limits: maximum `timeout_ms`, form-encoded bodies, secret references in headers, request signing.
9. Telnyx naming for X- SIP header variables; SIP URI `To` on `ai_calls`.
10. Interruption settings: the public Telnyx OpenAPI shows only `enable`, while earlier research used `disable_greeting_interruption` and `start_speaking_plan`.

The per-file `open_questions` lists hold the full set.

## Notes

- The ElevenLabs OpenAPI spec is very large and changes often (for example the LLM enum, turn model `turn_v3`, TTS default `eleven_v4_turbo`). Re-check defaults before relying on them.
- One docs path I tried, `/docs/api-reference/workspace/webhooks/create`, redirects to sign-in, so it is not cited.
- The Telnyx OpenAPI `CallControlTransferToolParams` lists only `from` and `targets`. The other transfer fields (`warm_transfer_instructions`, `custom_headers`, `diversion`) exist elsewhere in the spec and in the create-assistant reference, as used in `competitors/vapi/tools.yaml`.
