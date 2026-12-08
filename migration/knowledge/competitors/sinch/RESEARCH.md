# Sinch research notes

Verified on 2026-12-07. Scope: Voice API v1 (callouts, SVAML, ICE/ACE/DiCE/PIE/Notify, AMD, recording, conferences) and v2 (preview), SMS REST API (xms), MMS JSON API, Conversation API (SMS channel), 10DLC and toll-free verification, Verification API, Number Lookup v2, Numbers API, Elastic SIP Trunking, Voice API static SIP trunks, authentication and callback signing, SDKs and regional hosts. Telnyx targets: Call Control, TeXML, Messaging, 10DLC, toll-free verification, Verify, Number Lookup, Numbers, SIP connections.

## Sources opened

Sinch (developers.sinch.com serves every page as Markdown at `<page>.md`, and the bundled OpenAPI files are authoritative for fields, enums and defaults):

- Index and agent guidance: https://developers.sinch.com/llms.txt (per product: `/docs/<product>/llms.txt`)
- OpenAPI bundles: `https://developers.sinch.com/_bundle/docs/<path>.yaml` for voice/api-reference/voice (v1 1.0.1), voice-2.0/api-reference/voice (2.0.59), sms/api-reference/sms, conversation/api-reference/conversation, verification/api-reference/verification (2.0.1), number-lookup-api-v2/api-reference/number-lookup-v2, numbers/api-reference/numbers (1.0.3), est/api-reference/est, 10dlc-registration/api-reference/10dlc-registration
- Voice v1: api-reference/voice, svaml, svaml/instructions, svaml/actions, svaml/streams, callbacks, voice/callbacks/{ice,ace,dice,pie,notify}, voice/callouts, amd_v2, recording, conference-dtmf, sip-trunking, authentication, authentication/signed-request, authentication/callback-signed-request, sdk/{node,py,java,dotnet}/syntax-reference
- Voice v2: migration, whatsnew, webhook-signature, authentication/oauth
- SMS: sms/api-reference (overview, regions, auth), sms/resources/message-info/message-parameterization
- MMS: mms/overview, mms/api-reference/{introduction,sendmms,mms-mo-postbacks}
- Conversation: callbacks, channel-support/sms/{set-up,properties}
- Verification: api-reference/authentication
- IAM: identity-access-management/authenticate/{authentication,oauth2}
- EST: est/getting-started; in-app endpoints: in-app-calling/misc/endpoints
- SDK repos and READMEs: github.com/sinch/sinch-sdk-{node,python,java,dotnet}; Node SDK `packages/sdk-client/src/utils/authorization.helper.ts` (signature header names), numbers request types, verification snippets; legacy github.com/sinch/sinch-java-sms, github.com/clxcommunications/sdk-xms-{python,php}
- Registries: npm, PyPI, Maven Central, NuGet, RubyGems, Packagist (existence, latest version, deprecation text)

Telnyx: OpenAPI spec https://raw.githubusercontent.com/team-telnyx/openapi/master/openapi/spec3.json (Call Control commands and webhook enums, messaging, 10DLC, toll-free verification, Verify, number lookup, numbers, SIP connections, custom storage), plus the docs URLs already cited by `knowledge/telnyx/*.yaml`.

## Notable findings

1. **SVAML is JSON returned from callbacks.** One app callback URL receives ICE/ACE/PIE/DiCE/Notify; the response body is `{"instructions": [...], "action": {...}}` with exactly one action. Mid-call control is `PATCH /calling/v1/calls/id/{callId}` with SVAML. The recommended Telnyx target is Call Control (JSON, event-driven), with TeXML as the alternative for teams that want "respond with instructions". In both cases the response-body pattern changes.
2. **runMenu runs whole menu trees on Sinch.** `menu(id)` navigation happens server-side; the app only sees PIE for `return(value)` or a completed sequence, and gets the *return value*, not the digit. On Telnyx each level is a gather round-trip, so the app needs a state machine and a digit -> value map. Defaults to carry: `timeoutMills` 5000 (Telnyx inter-digit 5000, but first-digit `timeout_millis` 60000), `repeats` vs `maximum_tries` (Telnyx default 3 = repeats + 1), `barge` default true.
3. **AMD**: only on `connectPstn` in a custom callout's ICE. Sync mode puts `amd.status` on ACE before the app replies; async sends Notify `amd`, then `amd_beep` / `amd_no_beep`. Telnyx Call Control is always async (`call.machine.detection.ended`, `call.machine.greeting.ended`); TeXML `AsyncAmd=false` reproduces sync. Values: `notsure` -> `not_sure`; Sinch `hangup` has no AMD result on Telnyx.
4. **Recording goes straight to the customer's S3/Azure (v2 also GCP)** with credentials inside SVAML. Telnyx uses connection-level custom storage credentials (`/custom_storage_credentials/{connection_id}`, backends gcs/s3/s3-generic/azure) and `call.recording.saved`. Per-call bucket paths and Sinch file naming do not carry over. Transcripts arrive as webhooks, not files.
5. **`indications` ringback codes match Telnyx `bridge.ringtone`** (same two-letter set). `connectSip.transport` and `callHeaders` map to `sip_transport_protocol` and `custom_headers` (key -> name).
6. **Conferences** are created implicitly by `conferenceId`. TeXML `<Conference>` keeps that model; Call Control needs create-then-join bookkeeping. Built-in hold music classes (`music1-3`) need hosted audio. Conference DTMF `detect` mode batches digits into PIE; Telnyx sends `call.dtmf.received` per digit.
7. **SMS REST API is end-of-sale (15 April 2026)**; Sinch sends new SMS work to the Conversation API. One SMS batch fans out to up to 1000 recipients with server-side `${param}` substitution; Telnyx is one recipient per request and templating moves into the app. `expire_at`, flash SMS, binary/UDH and TON/NPI have no Telnyx equivalent. Sinch returns MSISDNs without `+`.
8. **Callback auth is product-specific**: Voice v1 and Verification sign with `Authorization: application <key>:<HMAC>` plus `x-timestamp` (HMAC-SHA256 over verb, Content-MD5, content type, x-timestamp, path, with the Base64-decoded app secret). Voice v2 uses `service <key>:<sig>` plus CloudEvents headers. Conversation (and SMS when enabled by the account manager) uses `x-sinch-webhook-signature` over `rawBody.nonce.timestamp`. Numbers uses `x-sinch-signature`. All become Telnyx Ed25519 (`telnyx-signature-ed25519`, `telnyx-timestamp`).
9. **Three credential families**: project access keys (OAuth2 at `auth.sinch.com/oauth2/token`; Conversation, Numbers, Lookup, EST, 10DLC, Voice v2), application key/secret (Voice v1, Verification; Basic or signed), SMS service plan id plus API token (Bearer). MMS uses `x-api-key` on `api.ci.mblox.com`. All collapse to one Telnyx API key, with `connection_id`, `messaging_profile_id` or `verify_profile_id` taking over the "which app" role.
10. **Regional hosts everywhere**: SMS {us,eu,au,br,ca}, Conversation {us,eu,br}, calling {global,use1,euc1,sae1,apse1,apse2}, Voice v2 {global,us1,eu1,br1,sg1,au1}, SIP {region}.vp.sip.sinch.com. The SMS and Conversation regions must match.
11. **SDKs**: `@sinch/sdk-core` 1.9.0 plus scoped `@sinch/*` packages (npm `@sinch/elastic-sip-trunking` is marked deprecated); `sinch` 2.5.0 on PyPI (the README now lists Voice v2 only, not v1 or Verification); `com.sinch.sdk:sinch-sdk-java`; `Sinch` on NuGet. Legacy: `sinch-*` npm modules (2014-2019), `Sinch.ServerSdk` / `Sinch.SMS` / `Sinch.Verification` on NuGet, `com.sinch:sdk-sms` (package `com.sinch.xms`), CLX XMS SDKs (`clx-sdk-xms`, `com.clxcommunications:sdk-xms`, `clxcommunications/sdk-xms`, host `api.clxcommunications.com/xms`). No official Go, Ruby or PHP SDK found.
12. **Verification**: flash call and WhatsApp exist on Telnyx Verify. Data (seamless) verification, alpha codes and the per-request allow/deny `VerificationRequestEvent` do not. Expiry moves from `smsOptions.expiry` (HH:MM:SS) to `timeout_secs` or the profile default (300 s).
13. **Number Lookup v2** features `LineType`, `SimSwap`, `VoIPDetection` and `RND` (reassigned/disconnected). Only `LineType` maps (Telnyx `type=carrier`); the rest are blockers for fraud use cases.
14. **10DLC and toll-free verification field names map almost one-to-one** to Telnyx `/10dlc/brand`, `/10dlc/campaignBuilder` and `/messaging_tollfree/verification/requests`. The renames are listed in sms.yaml.

## Gaps by severity

| Gap | Severity | Where |
| --- | --- | --- |
| Moving approved Sinch 10DLC campaigns and toll-free verifications | blocker | sms.yaml |
| Data (seamless) verification | blocker | verification.yaml |
| SIM swap, VoIP probability, reassigned-number lookups | blocker | number-lookup.yaml |
| Server-side runMenu trees, barge=false, setCookie, speech menus | workaround | voice.yaml |
| Inline SVAML callouts; Voice v2 batch calling | workaround | voice.yaml |
| Per-call recording bucket/path | workaround | voice.yaml |
| Conference DTMF batching | workaround | voice.yaml |
| Batch fan-out with parameterization; expiry, flash, binary SMS; MMS slides and fallback; groups | workaround | sms.yaml |
| Inbound polling and binary MO | workaround | sms.yaml |
| Conversation contacts/history and cross-channel fallback | workaround | conversation.yaml |
| Verification mobile SDK flows, request-event allow/deny | workaround | verification.yaml |
| EST call blocking rules, forward-to-PSTN failover | workaround | sip-trunking.yaml |
| Sinch hold-music classes, AMD reason codes, batch summary DLRs, alpha OTP codes, per-trunk domain and CPS | cosmetic | various |

## Open questions (highest impact first)

1. Can a Sinch-registered 10DLC campaign be shared to Telnyx by TCR campaign ID, and does toll-free verification survive a port?
2. `connectPstn.dialTimeout` unit (seconds or ms; the docs example is 3000).
3. runMenu: does `mainMenu` or the menu with id `main` play first? Does `repeatPrompt` play on timeout too?
4. Telnyx DTMF pause syntax for `send_dtmf` / `send_digits_on_answer` (Sinch `w` = 500 ms).
5. Telnyx flash-call verification: does the app submit the full caller ID or a digit subset as the code?
6. Can Telnyx gather ignore input until the prompt ends (Sinch `barge=false`)?
7. Telnyx custom storage: per-recording object key/path?
8. Telnyx IP auth with CIDR ranges (EST ACLs), CNAM on inbound trunk calls, round-robin endpoints.
9. SMS HMAC callbacks: header names match Conversation per the Node SDK tests, but enablement is per account.
10. Python SDK 2.x dropped Voice v1 / Verification from its README; older 1.x Python code may use `sinch_client.voice.callouts.text_to_speech` (per the v1 syntax-reference page) and needs detection by import only.
11. Sinch callback response timeouts are not documented in seconds.

## Method notes

- `flow:` ids used: platform.auth, platform.webhook_security, platform.webhook_payload, platform.numbers, voice.outbound.call, voice.inbound.ivr, voice.inbound.forward, voice.conference, voice.recording, voice.transcription, voice.media_stream, voice.sip_trunking, msg.outbound.sms, msg.inbound.sms, msg.status, msg.compliance, verify.otp, lookup.number.
- Suggested new flow ids (under `unmapped`): voice.webrtc_client (connectMxp / in-app), voice.hold (park), voice.batch_campaign (v2 batches), voice.number_masking, msg.feedback, msg.whatsapp, msg.rcs, msg.ott, msg.contacts, msg.templates, fax.send.
- Parameter naming: SVAML as `instruction@field` / `action@field` (`connectPstn@cli`, `runMenu@menus.timeoutMills`), JSON request/callback fields as dotted paths (`ttsCallout.destination.endpoint`, `menuResult.type`), API parameters by plain name.
- Telnyx field names were checked against the Telnyx OpenAPI spec. Where a Telnyx behaviour was not confirmed, the mapping says so and the item is listed under `open_questions`.
- The Voice v2 coverage is coarser than v1 because v2 is in preview and lacks conferencing; most production Sinch voice code found in customer repos is expected to be v1.
