# Vonage (formerly Nexmo) research notes

Verified on 2026-12-07. Scope: Voice API (NCCO, Calls API, answer/event webhooks, WebSocket media), Messages API (SMS, MMS; WhatsApp/RCS/Viber/Messenger noted as unmapped), legacy SMS API, delivery receipts, inbound messages, 10DLC, Verify v2 and legacy Verify v1, Number Insight, Numbers API, Applications API, Programmable SIP / SIP Trunking, auth (JWT vs API key/secret), signed webhooks, and SDK detection. Video API, Client SDK, Conversations, VBC and Cloud Runtime are listed as unmapped.

Files: `detection.yaml`, `voice.yaml`, `messaging.yaml`, `verify.yaml`, `number-insight.yaml`, `sip-trunking.yaml`, `platform.yaml`.

## Sources opened

Vonage:

- OpenAPI specs downloaded from the developer portal (authoritative for fields, enums, defaults): `https://developer.vonage.com/api/v1/developer/api/file/{voice,messages,sms,verify,verify.v2,number-insight,numbers,application.v2,account,10dlc,subaccounts}?format=json&download=true`
- NCCO reference: https://developer.vonage.com/en/voice/voice-api/ncco-reference
- Voice API reference: https://developer.vonage.com/en/api/voice
- Voice webhook reference: https://developer.vonage.com/en/voice/voice-api/webhook-reference
- WebSockets: https://developer.vonage.com/en/voice/voice-api/concepts/websockets
- Programmable SIP: https://developer.vonage.com/en/voice/voice-api/concepts/programmable-sip , https://developer.vonage.com/en/api/psip
- SIP trunking: https://developer.vonage.com/en/sip/technical-details , https://developer.vonage.com/en/sip/sip-dashboard
- Webhooks and signing: https://developer.vonage.com/en/getting-started/concepts/webhooks , https://developer.vonage.com/en/getting-started/concepts/signing-messages
- Authentication: https://developer.vonage.com/en/getting-started/concepts/authentication
- 10DLC: https://developer.vonage.com/en/api/10dlc , https://developer.vonage.com/en/10-dlc/linking-numbers
- SDK sources: github.com/Vonage/vonage-node-sdk (packages/voice, verify2, messages, number-insights, numbers), github.com/Vonage/vonage-python-sdk (voice, verify, messages, sms, number_insight READMEs)
- Registries checked for package names and deprecation: npm, PyPI, RubyGems, Maven Central, NuGet, Packagist, proxy.golang.org

Telnyx:

- OpenAPI spec (Call Control dial/transfer/gather/speak/playback/record/streaming, TeXML REST Calls, messages, verify, verify_profiles, number_lookup, 10dlc, texml_applications, messaging_profiles, callback schemas): https://raw.githubusercontent.com/team-telnyx/openapi/master/openapi/spec3.json
- TeXML full docs export (Dial, Number, Sip, Say, Play, Gather, Record, Conference, Pause, Stream, Start, HttpRequest, REST recordings): https://developers.telnyx.com/public/llms/calling/texml-full.txt
- Existing Telnyx targets in `knowledge/telnyx/*.yaml`.

## Which Telnyx product to target

| Vonage construct | Recommended Telnyx target | Why |
| --- | --- | --- |
| answer_url returning NCCO (talk, stream, input, connect, conversation, record, wait, notify) | TeXML | Same document-per-webhook model; input/connect eventUrl returning a new NCCO maps to Gather/Dial `action` returning TeXML. |
| Calls API REST control (PUT /calls/{uuid} talk, stream, dtmf, mute, earmuff, transfer) | Call Control | Per-call commands (speak, playback_start, send_dtmf) exist only there; mute/hold via conference participants. |
| connect → websocket | Call Control streaming | Only Call Control offers L16 linear PCM (8–48 kHz); TeXML `<Stream>` has no L16. |
| Async AMD (`advanced_machine_detection.mode=default`) driving app logic | Call Control (or TeXML `AsyncAmd=true`) | Event-driven results while the call continues. |
| Messages / SMS API | Messaging API (`/v2/messages`) + messaging profile | One send shape for SMS/MMS. |
| Verify v1/v2 | Verify API + Verify Profile | Workflow fallback must move into app code. |
| Number Insight | Number Lookup | Basic → no type, Standard/Advanced → `type=carrier`, cnam → `caller-name`. |
| Programmable SIP domain (app) / SIP trunk (trunk) | TeXML/Call Control application / SIP connection + Outbound Voice Profile | |

## Notable findings

1. **Number format.** Vonage APIs and webhooks use E.164 without `+` (`447700900000`) across Messages, SMS, Voice and Verify. Telnyx requires `+E.164` on requests and sends `+` in webhooks. Every send and every database lookup keyed on webhook numbers must be normalised. This is the most widespread silent breakage.
2. **Two auth schemes in one codebase.** Voice API accepts only RS256 JWTs minted from application id + private key; Messages and Verify v2 accept JWT or Basic; SMS, Numbers, Number Insight, Verify v1, Account, PSIP and 10DLC use API key/secret. All collapse into one Telnyx API key; JWT minting and private-key files go away.
3. **Signed webhooks are HS256 JWTs** in the standard `Authorization` header (claims `iss=Vonage`, `payload_hash`, `api_key`, `application_id`), keyed by the account signature secret, on by default for Messages/Voice/Verify (older Voice apps need `signed_callbacks`). Legacy SMS uses a `sig` parameter (MD5 hash default, or HMAC MD5/SHA1/SHA256/SHA512). Telnyx uses Ed25519 headers verified with a public key. There is no Vonage-specific header to scan for, so detection relies on SDK helpers.
4. **Webhook shapes and methods.** Voice answer webhook defaults to GET with query params; event webhook POST JSON; legacy SMS inbound/DLR default to GET query (configurable `httpForwardMethod`). TeXML application `voice_method` defaults to post. Messages API uses separate inbound and status URLs; Telnyx sends both to one messaging-profile URL.
5. **WebSocket protocol is a full rewrite.** Vonage: first text frame `websocket:connected` with custom headers, then raw binary 16-bit LE PCM (~20 ms), `{"action":"clear"}`/`{"action":"notify"}` commands, `websocket:dtmf` events, failover/keepalive/reconnect options, and the socket is a separate call leg. Telnyx: JSON text frames with base64 payloads (`connected`/`start`/`media`/`stop`), `clear`/`mark`, a fork of the existing leg, reconnect to the same URL only. Keep L16 by using Call Control `stream_codec=L16` and `stream_bidirectional_mode=rtp`.
6. **Default flips the agent must preserve:**
   - `ringing_timer` 60 s vs TeXML `Timeout` 30 s; `connect@timeout` 60 vs `<Dial timeout>` 30.
   - `length_timer` / `connect@limit` 7200 s vs TeXML `TimeLimit`/`timeLimit` 14400 s.
   - `input@dtmf.maxDigits` 4 (max 20) vs 128; `input@dtmf.timeOut` 3 s vs `<Gather timeout>` 5 s; `submitOnHash` false vs `finishOnKey` `#`.
   - `wait@timeout` 10 s vs `<Pause length>` 1 s (max 180 vs 7200).
   - `record@timeOut` 7200 vs `<Record maxLength>` 3600; `beepStart` off vs `playBeep` true; mono unless `split=conversation` vs `<Record channels>` dual; `endOnKey` single key vs any key.
   - `record` without an end condition is asynchronous on Vonage; `<Record>` blocks in TeXML (use `<Start><Recording>`, `<Dial record>` or Call Control `record_start`).
   - TeXML `<Say>` default voice `man` (en-US basic) ignores `language` unless a premium/alice voice is set.
   - Verify v2 `code_length` 4 vs Telnyx profile default 5; v1 `sender_id` `VERIFY` vs Telnyx `alpha_sender` `Telnyx`.
   - `conversation@startOnEnter` true vs Call Control join `start_conference_on_enter` false (TeXML default true).
7. **AMD:** Vonage `behavior=hangup` (platform hangs up on machine) has no Telnyx equivalent; hang up from the handler. Vonage AMD events use `call_uuid` instead of `uuid`. `beep_timeout` 30–120 s vs TeXML `MachineDetectionTimeout` max 60 s.
8. **Verify model inverts.** Vonage runs up to 3 channels automatically (`workflow`, `channel_timeout` between attempts); Telnyx triggers one channel per call with `timeout_secs` = code validity. Brand, locale and sender are per-request on Vonage but per-profile on Telnyx. Wrong code is HTTP 400 on Vonage v2 (SDK throws), `response_code: rejected` on Telnyx. v1 returns string statuses (`0`, `16`, `17`).
9. **Messages extras with no Telnyx field:** `client_ref` echo, `ttl`, `failover` across channels, `trusted_recipient`, India DLT `entity_id`/`content_id`; legacy binary/flash SMS (`type=binary`, `udh`, `message-class`).
10. **SDK landscape.** Node: `@vonage/server-sdk` 3.x plus ~30 scoped packages (several deprecated: `@vonage/meetings`, `@vonage/proactive-connect`, legacy `nexmo`). Python v4 splits into `vonage-*` packages with `vonage_*` import names. Java `com.vonage:server-sdk` (legacy `com.nexmo:client`), .NET `Vonage` (legacy `Nexmo.Csharp.Client`), PHP `vonage/client` (legacy `nexmo/client`), Ruby `vonage` (legacy `nexmo`). Go `github.com/vonage/vonage-go-sdk` has not released since v0.14.0 (2021-12-01). Node SDK fields are camelCase (`answerUrl`, `ringingTimer`, `advancedMachineDetection`, `clientRef`); parameter rows list both spellings.

## Gaps by severity

| Gap | Severity | File | Notes |
| --- | --- | --- | --- |
| connect to VBC extension | blocker | voice.yaml | No Telnyx equivalent. |
| Binary / flash SMS (legacy SMS API `type=binary`, `udh`, `message-class`) | blocker | messaging.yaml | Not on Telnyx `/v2/messages`; confirm with Telnyx. |
| Vonage-CSP 10DLC campaigns moving to Telnyx | blocker | messaging.yaml | Sharing path unconfirmed; may require re-registration before port. |
| Verify email, Silent Auth, RCS channels | blocker | verify.yaml | No Telnyx Verify channel. |
| WebSocket binary PCM protocol, failover URIs, keepalive | workaround | voice.yaml | Rewrite handler; Call Control L16; LB for failover. |
| AMD `behavior=hangup`, `random_from_number` | workaround | voice.yaml | Code it in the handler. |
| `length_timer` > 14400 s; `ringing_timer` < 5 s on TeXML | workaround | voice.yaml | Call Control or accept caps. |
| mute/earmuff on non-conference legs; `canHear`/`canSpeak` matrices | workaround | voice.yaml | Conference + supervisor roles. |
| input async DTMF mode; speech maxDuration/sensitivity/saveAudio | workaround | voice.yaml | Call Control `call.dtmf.received`, separate recording. |
| Multichannel (up to 32) recording; ogg | workaround / cosmetic | voice.yaml | Dual channel only. |
| Client SDK users (`connect type=app`) | workaround | voice.yaml | Telnyx WebRTC SDK + SIP credentials. |
| Messages `failover`, `client_ref`, `ttl`, DLT IDs | workaround | messaging.yaml | App-side fallback and reference mapping. |
| Verify automatic workflow, per-request brand/locale/sender, PSD2 wording | workaround | verify.yaml | App-driven channel fallback; one profile per combination. |
| NI reachability, roaming, original carrier, non-NANP porting | workaround | number-insight.yaml | Not in Telnyx lookup. |
| 200 digest users per SIP domain | workaround | sip-trunking.yaml | Telephony credentials / multiple connections. |
| Subaccounts | workaround | platform.yaml | Managed accounts unconfirmed. |
| talk/stream `level`, Google/Deepgram TTS voices, per-segment DLR status | cosmetic | voice.yaml, messaging.yaml | |

## Open questions (highest impact first)

1. Can Call Control commands (speak, playback_start, send_dtmf) be sent to calls created via TeXML using the `CallControlId` from TeXML callbacks? Decides whether NCCO apps that also use `PUT /v1/calls/{uuid}/talk|stream|dtmf` can stay on TeXML.
2. Can Vonage-registered 10DLC campaigns be shared to Telnyx through TCR, or must they be re-registered?
3. Does TeXML `<Gather finishOnKey="">` disable the terminating key (Vonage `submitOnHash` false)? `speechTimeout` default, and does `timeout` govern speech start?
4. Can a Telnyx message carry a client reference or validity period at send time (payload schema has `tags` and `valid_until`; send schema lists neither)?
5. Telnyx binary SMS / UDH support.
6. Telnyx Verify: alphanumeric `custom_code`; behaviour on concurrent verifications (Vonage 409); max wrong attempts; cancel endpoint; app hash in templates.
7. How inbound SIP `X-` headers reach TeXML (Vonage `SipHeader_X-*`), and Telnyx WebSocket `dtmf` event fields.
8. Does Telnyx IP authentication accept CIDR ranges (Vonage PSIP `acl` uses CIDR)? iLBC / Speex16 codec support.
9. `<Start><Recording>` attributes; TeXML `<Say>` SSML support.
10. `MachineDetectionTimeout` default (30000 ms in REST spec vs 3500 ms in `<Number>` docs).
11. Telnyx `caller_identity.entity_type` values (for Vonage `caller_type`), Telnyx equivalent of Vonage subaccounts, Vonage porting-out requirements.

## Method notes

- Request fields, enums and defaults come from the Vonage OpenAPI specs served by developer.vonage.com (the public GitHub `api-specification` repo is no longer available); NCCO details from the NCCO reference page (NCCO is not in the OpenAPI specs).
- Telnyx field names and defaults come from the Telnyx OpenAPI spec and the TeXML full-text export.
- Status-value mappings (Messages/DLR to Telnyx, NI network_type to carrier.type) are migration choices, flagged as such in notes.
- `flow:` ids used: platform.auth, platform.webhook_security, platform.webhook_payload, platform.numbers, voice.outbound.call, voice.inbound.ivr, voice.inbound.forward, voice.conference, voice.recording, voice.transcription, voice.media_stream, voice.sip_trunking, msg.outbound.sms, msg.inbound.sms, msg.status, msg.compliance, verify.otp, lookup.number.
- Suggested new flow ids (under `unmapped`): `voice.webrtc_client`, `voice.pbx_integration`, `voice.whatsapp_calling`, `platform.usage_stats`, `platform.billing`, `platform.subaccounts`, `platform.data_retention`, `platform.hosting`, `msg.whatsapp`, `msg.rcs`, `msg.ott_channels`, `msg.email`, `verify.silent_auth`, `lookup.fraud_score`, `video.sessions`.
- No queue construct exists in NCCO; apps that hold callers use `conversation` with `musicOnHoldUrl`, mapped under voice.conference.
