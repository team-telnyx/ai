# SignalWire research notes

Verified on 2026-12-07 against signalwire.com/docs and developers.telnyx.com.

## Method

- `developer.signalwire.com` now 301-redirects to `signalwire.com/docs/...`. Current pages keep their path. The legacy RELAY realtime SDK and Node SDK references (`/sdks/reference/realtime-sdk`, `/sdks/reference/node-sdk`) redirect to the docs root, so they are no longer published. Every citation uses the canonical `signalwire.com/docs` URL.
- SignalWire serves every docs page as Markdown (`<url>.md`). Using the docs sitemap, about 380 pages were downloaded as Markdown and read directly: cXML, Compatibility REST, SWML, AI, server SDK guides and references, platform, and selected REST APIs. Attribute tables, defaults and ranges are therefore exact.
- Legacy SDK method and parameter names (`@signalwire/realtime-api` v3/v4, `@signalwire/node` v2) come from the TypeScript declarations published on unpkg. Package facts (names, versions, dependencies) come from the npm, PyPI, RubyGems, NuGet and Packagist registries and the Go module proxy.
- Telnyx-side facts were taken from the OpenAPI blocks in the Call Control command pages (`/api-reference/call-commands/*.md`) and the TeXML verb pages fetched as Markdown. They were also cross-checked against the already-verified `competitors/twilio`, `competitors/vapi` and `competitors/bandwidth` files.
- Anything that could not be confirmed is listed under `open_questions` and is not stated as fact.

## Files

| File | Mappings | Parameters | Gaps | Unmapped | Open questions |
|---|---|---|---|---|---|
| detection.yaml | n/a | 7 ecosystems, 21 packages, 12 console_config entries | n/a | n/a | 5 |
| compatibility-voice.yaml | 9 | 89 | 8 | 6 | 5 |
| swml.yaml | 8 | 87 | 3 | 5 | 3 |
| relay.yaml | 8 | 49 | 2 | 4 | 3 |
| ai-agents.yaml | 1 | 53 | 5 | 3 | 5 |
| messaging.yaml | 4 | 34 | 2 | 3 | 3 |
| platform.yaml | 7 | 54 | 1 | 2 | 3 |

Totals: 37 mappings, 366 parameter rows, 21 gaps (1 blocker), 23 unmapped constructs. `loadKnowledge().problems` is `[]`, and `lintKnowledge` reports no SignalWire warnings.

## Programming models and how they map

| SignalWire model | How to recognise it | Telnyx target |
|---|---|---|
| Compatibility API + cXML (LaML) | `@signalwire/compatibility-api`, PyPI `signalwire`, `RestClient.LaML.*`, `/api/laml/2010-04-01/Accounts/...`, `X-SignalWire-Signature` | TeXML (closest; the same rules as the Twilio→TeXML mapping) |
| SWML | JSON/YAML with `sections.main`, `say:` URLs, `SWAIG`, `record_call`, `join_conference`, and so on; `/api/calling/calls` | TeXML for linear IVRs; Call Control when the script uses in-document logic |
| RELAY | `@signalwire/realtime-api`, `@signalwire/node`, `RelayClient`/`RelayConsumer`, `relay.signalwire.com` | Call Control (adds a public webhook) |
| AI Agents | SWML `ai`, `AgentBase` (`signalwire-sdk`, `signalwire-agents`, `@signalwire/sdk`), `/api/fabric/resources/ai_agents` | Telnyx AI Assistants (rebuild; no importer) |
| Messaging | compat `Messages`, `/api/messaging/messages`, Messaging SWML `reply`, RELAY `messaging.send` | `POST /v2/messages` + messaging profile webhooks |

## Separating SignalWire from Twilio

cXML is TwiML-compatible, so Twilio's TwiML patterns also match cXML files. Also, several SignalWire compatibility SDKs install Twilio's SDK as a dependency:

- PyPI `signalwire` 2.1.1 pins `twilio==6.54.0`, and its `RequestValidator` wraps `twilio.request_validator`.
- The `signalwire` gem depends on `twilio-ruby`.
- Packagist `signalwire-community/signalwire` requires `twilio/sdk`.
- The legacy npm package `signalwire` depends on `twilio`.
- The C# compat SDK is used through Twilio namespaces (`using Twilio.TwiML;`, `TwilioClient.Init(..., new Dictionary<string, object> { ["signalwireSpaceUrl"] = ... })`).

Detection therefore relies on SignalWire-only evidence:

- packages and imports (`@signalwire/*`, `signalwire`, `signalwire_agents`, `Signalwire::`, `SignalWire\`, `signalwireSpaceUrl`)
- env vars `SIGNALWIRE_*` (`SIGNALWIRE_PROJECT_ID`, `SIGNALWIRE_API_TOKEN`, `SIGNALWIRE_SPACE_URL`, `SIGNALWIRE_SIGNING_KEY`, `SIGNALWIRE_JWT_TOKEN`, and the legacy `SIGNALWIRE_API_HOSTNAME` and `SIGNALWIRE_API_PROJECT`), plus `SWML_*` from the Agents SDK
- hosts: `*.signalwire.com/api/...`, `/api/laml/2010-04-01`, `relay.signalwire.com`, `*.sip|dapp|verto.signalwire.com`, `/laml-bins/`
- cXML-only markup: `<Verto>`, `<Denoise>`, `recordingStorageUrl`, `Record storageUrl`, `authorizationBearerToken`, `emitCallQuality`, `streamSslValidateCertificate`
- SWML markers: `SWAIG`, `post_prompt_url`, `web_hook_url`, SWML-only method keys, `say:` URLs
- webhook headers `X-SignalWire-Signature` and `X-Signalwire-SHA256-Signature`

A smoke scan of a synthetic repo flagged SignalWire (packages, env vars, markup, imports, hosts) and, as expected, Twilio too. Twilio was flagged on the cXML `<Response>`/`<Dial>` and on `VoiceResponse`.

**Planner note:** `scan` matches each competitor independently, so a SignalWire compat repo usually reports Twilio as well. When SignalWire evidence is present, treat Twilio signals as SignalWire unless there is also `api.twilio.com` or `TWILIO_*` evidence. This rule cannot be expressed in `detection.yaml`. It needs a planner or scan change outside this folder.

## Key behaviour differences (agent must preserve)

1. **Ids:** SignalWire Call SIDs and AccountSid are UUIDs (AccountSid is the Project ID). Telnyx CallSid is a `v3:` call control id.
2. **Auth:** SignalWire uses Basic `ProjectID:APIToken` against the per-customer Space host (`{space}.signalwire.com`). Telnyx uses a Bearer API key against the fixed `api.telnyx.com`. Tokens are scoped, so a 401 can mean a missing scope.
3. **Signatures:**
   - Compat webhooks use Twilio's algorithm (base64 HMAC-SHA1 of the URL plus sorted params), keyed by the project **Signing Key** and sent in `X-SignalWire-Signature`. The SDK validators also accept `X-Twilio-Signature`.
   - SWML and AI requests use hex HMAC-SHA1 over `url + raw_body`. Call requests add `X-Signalwire-SHA256-Signature`.
   - Telnyx uses Ed25519 over `timestamp|body` with a public key. Every validator must be rewritten.
4. **Defaults that differ (cXML to TeXML):**
   - Dial `timeout`: max 600 on SignalWire, 120 on Telnyx.
   - Create-call `Timeout` default: 60 on SignalWire, 30 on Telnyx.
   - Gather `speechTimeout="auto"`: not documented on Telnyx.
   - Say default voice: `woman` on SignalWire; `gcloud.*` voices are unavailable on Telnyx.
   - Record and Conference `trim` default: `trim-silence` on SignalWire, none on Telnyx.
   - Record `maxLength=0`: 3600 s on SignalWire, infinite on Telnyx.
   - AMD timeout: seconds on SignalWire, milliseconds on Telnyx.
5. **SignalWire-only storage:** `recordingStorageUrl` and `storageUrl` upload recordings straight to the customer's bucket. On Telnyx the app must download them from the callback; Telnyx recording URLs are short-lived.
6. **Stream:**
   - SignalWire authenticates with `authorizationBearerToken`. TeXML has no token attribute; use Call Control `stream_auth_token` or verify the Ed25519 handshake.
   - Codec strings differ (`L16@16000h`).
   - The WebSocket frames use Twilio's camelCase shape and must be re-parsed.
7. **SWML:**
   - `transfer` and `execute` are control flow, not call transfers.
   - `play` uses `say:`, `silence:` and `ring:` URL schemes.
   - In-document `cond`, `switch`, `set` and `request` logic must move into app code.
   - `connect` supports `serial_parallel`, `queue:`, `call:` and Resource Address targets.
8. **RELAY** is an outbound WebSocket. Call Control needs a public HTTPS webhook, and every `await action.ended()` sequence becomes an event-driven state machine keyed by `call_control_id` and `client_state`. `gather_using_speak` is DTMF-only, so speech prompts need `gather_using_ai` or TeXML.
9. **AI agents:**
   - Telnyx imports only Vapi, ElevenLabs and Retell, so SignalWire agents are rebuilt.
   - SWAIG requests wrap arguments in `argument.parsed[0]`; Telnyx webhook tools post the arguments directly.
   - SWAIG `action` (SWML, hangup, transfer, set_global_data) must become Telnyx transfer and hangup tools or Call Control commands.
   - The contexts and steps workflow engine and per-language voices have no equivalent.
10. **Messaging:** cXML `<Message>` and SWML `reply` become `POST /v2/messages` calls. `custom_variables` are not echoed back in Telnyx status webhooks. Status `initiated` has no Telnyx equivalent.
11. **Port-out:** SignalWire Support must unlock each number ($5.00 per number) and supply the account number and PIN before the Telnyx porting order.

## Gaps by severity

**Blocker**
- `<Dial><Verto>`: SignalWire WebRTC/Verto clients. The browser and app clients must move to the Telnyx WebRTC SDK. The SIP URI for dialing a Telnyx credential is unconfirmed.

**Workaround**
- cXML:
  - Gather `speechTimeout="auto"` and `actionOnEmptyResult`
  - `gcloud.*` voices
  - `recordingStorageUrl` and `storageUrl`
  - conference mute and hold events
  - conference streams
  - Dialogflow `<VirtualAgent>`
- SWML in-document logic; Resource Address and `call:` targets; AI summary in live transcription.
- RELAY: no public endpoint; DTMF-only `gather_using_speak`.
- AI: no importer; contexts and steps; SWAIG actions; multilingual voices.
- Messaging: markup replies; `custom_variables` echo.
- Platform: TeXML instruction-fetch signature (shared open question with Twilio).

**Cosmetic**
- AI pronunciation dictionary and regex hints.

**Unmapped (suggested flow ids)**
- `voice.noise_suppression` (`<Denoise>`, SWML `denoise`)
- `voice.payments` (`<Pay>`, SWML `pay`)
- `fax.send_receive`
- `video.room` (`<Connect><Room>`, Video)
- `chat.realtime` (Chat, PubSub)
- `platform.realtime_tasks` (RELAY Task)
- `voice.ai_agent_assist` (`ai_sidecar`, `amazon_bedrock`)
- `voice.webrtc_client`
- `platform.routing` (Fabric Resources and Addresses)
- `msg.rcs`
- `msg.ai_agent`
- `voice.testing` (`<Echo>`)
- `voice.other`

## Top open questions

1. Does SignalWire send `X-Twilio-Signature` as well as `X-SignalWire-Signature` on compat webhooks? The SDKs accept both, but no docs page says SignalWire sends it.
2. Can Telnyx Call Control deliver events over an outbound WebSocket, so RELAY apps without public endpoints can migrate?
3. Which header carries the call id on Telnyx synchronous webhook tools? It is needed to replace SWAIG `call_id`.
4. Does TeXML `<Stream codec>` accept L16 at 16 or 24 kHz? Does TeXML `<Conference beep>` accept `onEnter` and `onExit`? Do TeXML Bins support mustache templating?
5. What are the Maven Central coordinates for the SignalWire Java SDK? The repo declares `com.signalwire:signalwire-sdk`, but Maven Central has no such artifact.
6. What are the option names for the new `@signalwire/sdk` RELAY methods (`joinConference`, `queueEnter`, `ai`)? Only the method list was read.

## Sources opened

**SignalWire** (all under `https://signalwire.com/docs/`)
- Index files: `llms.txt`, `sitemap.xml`.
- Compatibility API:
  - `compatibility-api`, `compatibility-api/authorization`, `compatibility-api/rest/client-sdks`
  - `compatibility-api/guides/{webhooks,webhook-security,mustache-templates,send-sms,receive-sms,gather-user-input}`
- cXML:
  - `compatibility-api/cxml` and `compatibility-api/cxml/reference/voice`
  - voice verbs `.../voice/{conference,connect,denoise,dial,echo,enqueue,gather,hangup,leave,number,pause,pay,play,queue,record,redirect,refer,reject,room,say,sip,sms,stream,verto,virtual-agent}`
  - `.../messaging/{message,redirect}`, `.../fax/*`
- Compat REST:
  - `calls/{create-a-call,update-a-call,...}` and `messages/{create-message,webhooks/sms-status-callback}`
  - `incoming-phone-numbers/*`, `available-phone-numbers/search-local-available-phone-numbers`
  - `streams/*`, `cxml-scripts/*`, `applications/*`
- SWML:
  - `swml`, `swml/reference/calling`
  - `swml/reference/calling/{answer,play,prompt,connect,record,record-call,stop-record-call,detect-machine,enter-queue,join-conference,send-sms,hangup,transfer,execute,request,sip-refer,stream,tap,live-transcribe,transcribe,denoise,send-digits}`
  - `swml/reference/calling/ai` with `{prompt,params,languages,swaig,swaig/functions,swaig/functions/data-map,swaig/includes}`
  - `swml/reference/messaging` with `{reply,receive}`
  - `swml/guides/{webhook-security,remote-server,deployment,swaig}`
- REST APIs:
  - `apis/rest/calls/call-commands`, `apis/rest/messages/create-message`
  - `apis/rest/phone-numbers/{update-phone-number,search-available-phone-numbers,purchase-phone-number,list-phone-numbers}`
  - `apis/rest/sip-endpoints/{create,list}-sip-endpoint(s)`, `apis/rest/domain-applications/{create,list}-domain-application(s)`
  - `apis/rest/ai-agents/ai-agents-custom/{create,list}-ai-agent(s)`
  - `apis/rest/{swml-scripts,swml-webhook,cxml-webhook,call-flows,number-groups,resources}` list pages
  - `apis/rest/campaign-registry/{brands,campaigns}` list pages
  - `apis/rest/multi-factor-authentication/*`, `apis/rest/phone-number-lookup/lookup-phone-number`
  - `apis/rest/webhooks/{message-status-callback,call-state-status-callback,inbound-message-webhook}`
- Server SDKs:
  - `server-sdks/guides/{installation,relay-client,security,build-ai-agents,swaig,contexts-workflows,builtin-skills}` and the rest of the guides
  - `server-sdks/reference/{python,typescript}/{relay,agents,rest}` and their direct children
  - `server-sdks/reference/python/agents/agent-base/{add-language,define-tool,add-skill}`
- Platform:
  - `platform/{webhooks,your-signalwire-api-space,phone-numbers,porting-out-of-signalwire}`
  - `platform/voice/sip`, `platform/voice/sip/{sip-credentials,trunking,bring-your-own-carrier}`
  - `platform/messaging`, `platform/messaging/send-and-receive-messages`
  - `platform/ai`, `platform/ai/{tool-calling,vapi}`

**Packages**
- npm registry: `@signalwire/{compatibility-api,realtime-api,node,sdk,js,swaig,webrtc}`, `signalwire`.
- PyPI: `signalwire`, `signalwire-sdk`, `signalwire-agents`, `signalwire-swml`, `signalwire-swaig`.
- RubyGems: `signalwire`, `signalwire-sdk`. NuGet: `SignalWire-DotNet`. Packagist: `signalwire-community/signalwire`, `signalwire/signalwire`.
- Go module proxy: `github.com/signalwire/signalwire-go`. GitHub: `signalwire-go`, `signalwire-golang`, `signalwire-java`, `signalwire-dotnet`, `signalwire-typescript`.
- unpkg sources:
  - `@signalwire/compatibility-api@3.2.1` `lib/webhooks/webhooks.js` (signature algorithm and header fallback) and `dist/index.node.js` (env vars)
  - `@signalwire/realtime-api@4.2.2` voice, messaging and core type declarations
  - `@signalwire/realtime-api@3.13.0` `VoiceClient.d.ts`
  - `@signalwire/node@2.6.0` `Call.d.ts` and exports
- Wheel source: `signalwire-2.1.1` `request_validator.py` and `rest/__init__.py`.

**Telnyx** (all under `https://developers.telnyx.com/`)
- Call Control commands, read as OpenAPI from `api-reference/call-commands/{speak-text,gather-using-speak,gather-using-audio,gather,dial,transfer-call,answer-call,bridge-calls,send-dtmf,hangup-call,streaming-start,enqueue-call,recording-start,play-audio-url,transcription-start,sip-refer-a-call,start-ai-assistant,noise-suppression-start,reject-a-call}.md`.
- Conference commands: `api-reference/conference-commands/join-a-conference.md`.
- TeXML verbs: `docs/voice/programmable-voice/texml-verbs/{say,gather,dial,record,conference,stream}.md`.
- The command list comes from `public/llms/*.txt`.
- Other Telnyx facts (messaging, verify, lookup, numbers, assistants, signatures) are reused from the verified `competitors/twilio`, `competitors/vapi` and `competitors/bandwidth` files, and their source URLs are repeated in this folder's `sources`.
