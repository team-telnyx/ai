# Bandwidth research notes

Verified on 2026-12-07. Scope: Bandwidth Programmable Voice (BXML + Voice API v2), Messaging v2, Numbers (Dashboard/Iris), porting, MFA, Phone Number Lookup, Toll-Free Verification, 10DLC, and the matching Telnyx targets (TeXML, Call Control, Messaging, Verify, Numbers, Porting, Number Lookup).

## Sources opened

Bandwidth (dev.bandwidth.com and GitHub):

- BXML index: https://dev.bandwidth.com/docs/voice/bxml/
- BXML verbs: gather, transfer, speakSentence, playAudio, record, startRecording, conference, bridge, startStream, startTranscription, redirect, forward, ring, pause, sendDtmf, tag, hangup, startGather under https://dev.bandwidth.com/docs/voice/programmable-voice/bxml/
- Voice webhooks overview: https://dev.bandwidth.com/docs/voice/programmable-voice/webhooks/
- Gather webhook: https://dev.bandwidth.com/docs/voice/programmable-voice/webhooks/gather/
- Credentials: https://dev.bandwidth.com/docs/account/credentials/management/
- Applications: https://dev.bandwidth.com/docs/account/applications/
- Webhook Basic auth: https://dev.bandwidth.com/docs/numbers/webhooks
- Subscriptions v2 (HMAC): https://dev.bandwidth.com/docs/account/subscriptions-2
- Messaging overview and webhooks: https://dev.bandwidth.com/docs/messaging/ , https://dev.bandwidth.com/docs/messaging/webhooks/
- Campaign management: https://dev.bandwidth.com/docs/messaging/campaign-management/ , /csp , /imports
- Number search/order: https://dev.bandwidth.com/docs/numbers/guides/searchingForNumbers/
- MFA: https://dev.bandwidth.com/docs/mfa/
- Porting (search results): https://dev.bandwidth.com/docs/numbers/porting/port-ins , lnpChecker, port-out validation webhook
- OpenAPI spec bundled with every current SDK (authoritative for request fields, enums, defaults): https://github.com/Bandwidth/python-sdk/blob/main/bandwidth.yml
- SDK repos and manifests: github.com/Bandwidth/{python-sdk,node-sdk,ruby-sdk,java-sdk,csharp-sdk,php-sdk,node-numbers,python-numbers-sdk,ruby-bandwidth-iris,java-bandwidth-iris,php-bandwidth-iris,csharp-bandwidth-iris,node-bandwidth,python-bandwidth,ruby-bandwidth,java-bandwidth,php-bandwidth}
- Registries: npm, PyPI, RubyGems, Maven Central, NuGet, Packagist (package existence and deprecation flags)

Telnyx:

- TeXML full docs (llms export): https://developers.telnyx.com/public/llms/calling/texml-full.txt (Dial, Say, Play, Gather, Record, Conference, Pause, Redirect, Reject, Stream, Start, Stop, Transcription, Refer, REST commands, callbacks)
- Instruction fetching: https://developers.telnyx.com/docs/voice/programmable-voice/texml-instruction-fetching
- Media streaming: https://developers.telnyx.com/docs/voice/programmable-voice/media-streaming
- Webhook fundamentals: https://developers.telnyx.com/docs/development/api-fundamentals/webhooks/receiving-webhooks
- Messaging webhooks: https://developers.telnyx.com/docs/messaging/messages/receiving-webhooks
- Toll-free verification and 10DLC ISV/shared campaigns: https://developers.telnyx.com/docs/messaging/toll-free-verification , https://developers.telnyx.com/docs/messaging/10dlc/isv-reseller-onboarding
- OpenAPI spec (request fields, defaults, TeXML callback schemas): https://raw.githubusercontent.com/team-telnyx/openapi/master/openapi/spec3.json
- Porting away from Bandwidth: https://support.telnyx.com/en/articles/3947875-porting-away-from-bandwidth

## Notable findings

1. **Auth is OAuth2 client credentials now.** The current spec declares only OAuth2 (`https://api.bandwidth.com/api/v1/oauth2/token`, 1 h tokens). Legacy API Users (username/password) were set to be decommissioned on 2026-12-02. Codebases still on Basic auth may already be broken; the Telnyx swap removes token-refresh code entirely.
2. **SDK names changed several times.** Current: `bandwidth-sdk` (npm, PyPI, RubyGems, Maven `com.bandwidth.sdk:bandwidth-sdk`), `Bandwidth.Sdk` (NuGet, namespace `Bandwidth.Standard`), `bandwidth/sdk` (Packagist, namespace `Bandwidth\`, previously `BandwidthLib\`). Deprecated: `@bandwidth/voice`, `@bandwidth/messaging`, `@bandwidth/mfa`, `@bandwidth/bxml`, `node-bandwidth`, `ruby-bandwidth`, `bandwidth/catapult`, `com.bandwidth.sdk:bandwidth-java-sdk`. Numbers has its own SDK family (`@bandwidth/numbers`, `bandwidth-numbers-sdk`, `ruby-bandwidth-iris`, `bandwidth-java-iris-sdk`, `Bandwidth.Iris`, `bandwidth/iris`). No official Go SDK.
3. **Webhook model is the biggest code change.** Bandwidth voice callbacks are JSON (camelCase, `eventType` discriminator) and expect BXML for synchronous events. TeXML callbacks are form-encoded Twilio-style fields (`CallSid`, `Digits`, `SpeechResult`). Bandwidth messaging callbacks are a JSON array; Telnyx sends one JSON object.
4. **Callback auth differs.** Bandwidth uses HTTP Basic (401 challenge first) for voice and messaging; HMAC (`X-Bandwidth-Signature-SHA-256`) only for Subscriptions v2 and TFV. Telnyx uses Ed25519 (`telnyx-signature-ed25519`, `telnyx-timestamp`).
5. **Default flips the agent must preserve** (all would silently change behaviour):
   - Gather: Bandwidth `terminatingDigits` default none vs TeXML `finishOnKey` default `#`; `maxDigits` 50 vs 128.
   - Record: Bandwidth `maxDuration` 60 s vs TeXML `maxLength` 3600 s; `terminatingDigits` `#` vs any key; `fileFormat` wav vs mp3; no beep vs `playBeep=true`; mono vs dual.
   - StartRecording: mono vs TeXML REST dual.
   - AMD: Bandwidth async by default vs TeXML blocking by default; thresholds in seconds vs milliseconds; `silenceTimeout` yields `silence` on Bandwidth but machine on Telnyx.
   - Timeouts: Bandwidth `callTimeout` 1-300 s (decimal) vs TeXML 5-120 s (integer). Pause 0.1-86400 s vs 1-180 s.
   - Call Control `gather_using_speak.maximum_tries` default 3 vs Bandwidth `repeatCount` 1.
   - Say: TeXML default voice `man`; Bandwidth default female.
   - Stream codec: Bandwidth always PCMU 8 kHz; TeXML uses the call codec unless `codec="PCMU"`.
6. **Recording URLs on TeXML expire 10 minutes after the call.** Bandwidth recordings are fetched later through an authenticated API.
7. **Messaging media limit**: Telnyx total media under 1 MB per message; Bandwidth media API uploads up to 3.75 MB and Bandwidth-hosted media URLs need Bandwidth credentials.
8. **MFA expiry model inverts**: Bandwidth sets the validity window when checking (`expirationTimeInMinutes`), Telnyx sets it when sending (`timeout_secs` or profile default 300 s). Bandwidth `scope` has no Telnyx equivalent.
9. **TFV field names** mostly match one-to-one, with renames (`privacyPolicyUrl` to `privacyPolicyURL`, `termsAndConditionsUrl` to `termsAndConditionURL`, nested address/contact objects flattened, state must be the full name).
10. **Porting away**: Telnyx guidance says Bandwidth does not use BTN/account numbers for porting; request a CSR only when Bandwidth port-out validation is enabled.

## Gaps

| Gap | Severity | Notes |
| --- | --- | --- |
| Moving existing 10DLC campaigns off Bandwidth | blocker | Unclear path for Bandwidth-CSP-built campaigns; shared-campaign path exists for campaigns from another CSP. Must be settled before cutover. |
| Carry-over of approved toll-free verification after port | blocker | Not confirmed; may require resubmission on Telnyx before the port. |
| Background DTMF (`<StartGather>`) in markup | workaround | Call Control `call.dtmf.received`, or dtmf status events on dialed legs. |
| `<Bridge>` to an arbitrary call id in markup | workaround | Call Control bridge, or Conference/Queue in TeXML. |
| Conference callbacks returning BXML; coaching lists | workaround | Telnyx status callbacks are notifications; supervisor roles per call. |
| Real-time transcription to a WebSocket, language auto-detect | workaround | TeXML sends HTTP transcription callbacks only. |
| `<StopStream wait="true">`, 4 concurrent streams | workaround | Call Control or Pause/Redirect loops; one bidirectional stream per call on Telnyx. |
| Diversion stacking, per-call STIR/SHAKEN attestation, call priority | workaround | Propagate Diversion only; attestation is Telnyx-assigned. |
| Per-verb Basic auth, fallback URLs, `tag` | workaround | Signature verification, app-level failover, query parameters or `client_state`. |
| `<Ring answerCall="false">` | workaround | TeXML answers before fetching; use Call Control. |
| Message priority / expiration / tag on send | workaround | Not found on Telnyx send request. |
| MFA scope and sender choice | workaround | Verify profile per scope; Telnyx chooses the sender. |
| Bandwidth voice names (julie, kate, ...) | cosmetic | Choose a comparable Telnyx/Polly/Azure voice. |

## Open questions

Collected from the product files; the highest-impact ones first.

1. Can a Bandwidth-CSP 10DLC campaign be shared to Telnyx, or must it be re-registered? How are numbers assigned to campaigns on Bandwidth?
2. Does an approved toll-free verification follow the number after porting to Telnyx?
3. TeXML `<Gather finishOnKey="">`: accepted to disable the terminating key?
4. TeXML behaviour when `<Gather>`, `<Dial>` or `<Record>` has no `action` (continue to next verb?).
5. Default caller ID on TeXML `<Dial>` when `callerId` is omitted.
6. Do TeXML instruction-fetch requests carry Ed25519 signatures, and what exactly is signed for form-encoded bodies?
7. `MachineDetectionTimeout` default conflict (spec 30000 ms vs Dial docs 3500 ms).
8. Telnyx `/v2/messages` tag and expiration fields; maximum text length.
9. Name of the custom-parameter field in the Telnyx WebSocket `start` message; auth-token attribute on TeXML `<Stream>`.
10. TeXML `<Say>` SSML support; whether conference status callbacks accept TeXML responses.
11. Whether Bandwidth enforced the 2026-12-02 API User decommission.
12. Bandwidth `<Refer>` attributes and `<Start><Recording>` TeXML attributes (pages not reviewed).
13. Telnyx Verify sender selection and `code_length` range; Bandwidth MFA digits range (2-8 text vs min 4 in schema).
14. `Bandwidth.Net` on NuGet and `com.bandwidth.sdk:messaging` / `:numbers` on Maven: official and still used?

## Method notes

- Request fields, enums and defaults on both sides were taken from the vendors' OpenAPI specs where the HTML docs were thin; BXML attribute tables came from the dev.bandwidth.com verb pages.
- `flow:` ids used: platform.auth, platform.webhook_security, platform.webhook_payload, platform.numbers, voice.outbound.call, voice.inbound.ivr, voice.inbound.forward, voice.conference, voice.recording, voice.transcription, voice.media_stream, msg.outbound.sms, msg.inbound.sms, msg.status, msg.compliance, verify.otp, lookup.number.
- Suggested new flow ids (listed under `unmapped`): `voice.webrtc_client` (Bandwidth Endpoints/BRTC), `platform.usage_stats` (Voice statistics API), `msg.rcs` (Multi-Channel/RBM).
- `<Bridge>` was placed under `voice.inbound.forward` because it is how Bandwidth apps connect a caller to an agent leg; a dedicated `voice.bridge` flow may be cleaner.
