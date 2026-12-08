# Plivo research notes

Verified on 2026-12-07. Scope: Plivo Voice (Plivo XML, Call API, Conference, Multiparty Call, Audio Streaming, Recordings, machine detection), Messaging (Message API, MMS, Powerpack, delivery reports, inbound, 10DLC, toll-free verification), Verify, Lookup and CNAM, Zentrunk SIP trunking, and platform concerns (auth, signature validation, payloads, numbers, applications), mapped to Telnyx TeXML, Call Control, Messaging, Verify, Number Lookup and SIP connections.

Files: `detection.yaml`, `voice.yaml`, `messaging.yaml`, `verify.yaml`, `lookup.yaml`, `sip-trunking.yaml`, `platform.yaml`. Totals: 18 flow mappings, 325 parameter mappings, 31 gaps (2 blocker, 21 workaround, 8 cosmetic), 8 unmapped features, 30 open questions.

## Sources opened

Plivo docs were read as raw Markdown (`https://plivo.com/docs/<path>.md`, index at https://plivo.com/docs/llms.txt). The docs were restructured: older per-element URLs such as `/docs/voice/xml/getinput` return 404, and elements are now grouped on topic pages.

Plivo:

- Index: https://plivo.com/docs/llms.txt
- Voice XML: https://plivo.com/docs/voice/xml/overview , /input (GetDigits, GetInput), /audio-output (Speak, Play, DTMF), /routing (Dial, Number, User, Redirect, Hangup, Wait, PreAnswer), /record , /conference , /multiparty-call , /audio-streaming
- SSML and Polly voices: https://plivo.com/docs/voice/concepts/ssml
- Calls API (create, transfer, hang up, play, speak, DTMF, record, cancel): https://plivo.com/docs/voice/api/calls
- Conferences, Multiparty Calls, Recordings, Audio Streams, Endpoints APIs: https://plivo.com/docs/voice/api/conferences , /multiparty-calls , /recordings , /audio-streams , /endpoints
- Machine detection: https://plivo.com/docs/voice/concepts/machine-detection
- Callbacks and signature validation (V3): https://plivo.com/docs/voice/concepts/callbacks , https://plivo.com/docs/voice/concepts/signature-validation
- SIP authentication: https://plivo.com/docs/voice/concepts/sip-authentication , https://plivo.com/docs/account/api/sip-authentication
- Audio streaming protocol and Stream SDK: https://plivo.com/docs/voice-agents/audio-streaming/concepts/audio-streaming-guide , /audio-streaming-reference , https://plivo.com/docs/voice-agents/audio-streaming/integration-guides/plivo-stream-sdk
- Messaging: https://plivo.com/docs/messaging/api/messages , /api/overview , /concepts/callbacks , /concepts/signature-validation (V2) , /concepts/encoding-and-concatenation , /use-cases/receive-sms/receive-sms , /use-cases/send-an-mms/send-an-mms , /xml/message
- Powerpack: https://plivo.com/docs/messaging/concepts/powerpack , /api/powerpack , /api/numberpool
- 10DLC and toll-free: https://plivo.com/docs/messaging/api/10dlc/overview , /brand , /campaign , /number-linking , https://plivo.com/docs/messaging/api/toll-free-verification
- Verify: https://plivo.com/docs/programmable-api/verify/overview , /sessions , /api-overview
- Lookup and CNAM: https://plivo.com/docs/lookup , https://plivo.com/docs/numbers/cnam-lookup
- Zentrunk: https://plivo.com/docs/sip-trunking , /api/trunks , /api/calls , /concepts/technical-specifications , /concepts/sip-refer
- Numbers, applications, account: https://plivo.com/docs/numbers , /numbers/phone-numbers , /numbers/account-phone-numbers , /numbers/number-porting , /numbers/compliance , https://plivo.com/docs/account/api/overview , /application , /subaccount
- PHLO: https://plivo.com/docs/phlo/api/overview
- Migration guides (Twilio to Plivo, useful for naming): https://plivo.com/docs/voice/migrate/twilio , https://plivo.com/docs/messaging/migrate/twilio
- SDK source (env vars, hosts, method signatures): github.com/plivo/plivo-python (`plivo/rest/client.py`, `plivo/rest/phlo_client.py`, `plivo/resources/{calls,messages,lookup,verify,numbers,brand,campaign}.py`, `plivo/xml/getInputElement.py`), github.com/plivo/plivo-node (`lib/rest/client.js`, `package.json`)
- Registries: npm (`plivo`, `plivo-node`, `plivo-stream-sdk-node`, `plivo-browser-sdk`), PyPI (`plivo`, `plivo-stream-sdk`, `plivohelper`), RubyGems (`plivo`), Maven Central (`com.plivo:*`), NuGet (`Plivo`), Packagist (`plivo/plivo-php`, `plivo/php-sdk`), proxy.golang.org (`github.com/plivo/plivo-go/v7`)

Telnyx (read as Markdown from developers.telnyx.com, or via the API reference pages):

- TeXML verbs: gather, say, play, pause, hangup, reject, dial, conference, record, start, recording, suppression, stream, connect under https://developers.telnyx.com/docs/voice/programmable-voice/texml-verbs/
- Media streaming: https://developers.telnyx.com/docs/voice/programmable-voice/media-streaming
- TeXML REST create call (full field list): https://developers.telnyx.com/api-reference/texml-rest-commands/initiate-an-outbound-call
- Call Control dial (AMD config, streaming, recording fields): https://developers.telnyx.com/api-reference/call-commands/dial
- Call Control playback_start and speak: https://developers.telnyx.com/api-reference/call-commands/play-audio-url , https://developers.telnyx.com/api-reference/call-commands/speak-text
- Existing Telnyx targets in `knowledge/telnyx/*.yaml` and the verified Telnyx-side facts in `competitors/twilio/*.yaml` (messaging fields, Verify, number pool, recording URL lifetime, AMD values), reused where cited.

## Notable findings

1. **Plivo XML ports to TeXML attribute by attribute, but the input model differs.** `<GetDigits>` has separate first-digit (`timeout`, 5 s) and inter-digit (`digitTimeout`, 2 s) timers, `retries` (default 1) and `redirect="false"`; `<GetInput>` adds `executionTimeout` (15 s total) and `auto` end-of-input timeouts. TeXML `<Gather>` has one `timeout` (default 5 s, described as between digits), no retries, always transfers to `action`, and takes the HTTP method from the TeXML application rather than the verb.
2. **Default flips agents must preserve.** Speak voice WOMAN vs Say voice man; Record `maxLength` 60 vs 3600, `timeout` 15 s silence vs 0 (never), `finishOnKey` `#` vs any key; Conference sounds off vs `beep=true`; conference cap 20 vs 250; `<Stream>` default audio is 8 kHz L16 linear PCM vs the call codec (usually PCMU); messaging expiry 3 h vs 1 h; Powerpack Sticky Sender and Local Connect on by default.
3. **Machine detection is asynchronous and machine-only on Plivo.** `machine_detection=true` never blocks the answer XML and only calls `machine_detection_url` with `Machine=true` when a machine is found. TeXML defaults to blocking AMD (`AsyncAmd=false`) and reports humans too. `machine_detection=hangup` has no Telnyx equivalent. Plivo's advanced AMD parameters (initial_silence, initial_greeting, silence, maximum_words, maximum_speech_length, answer_time) follow the classic AMD parameter set and line up with Call Control `answering_machine_detection_config` fields; TeXML exposes only some of them.
4. **Plivo-only XML.** `<PreAnswer>` (early media), `<Wait silence|minSilence|beep>`, `<DTMF async>`, `<Hangup schedule>`, `Dial@confirmSound/confirmKey`, `Dial@dialMusic` (XML), `digitsMatch`, `<MultiPartyCall>` roles and coach mode. Most have workarounds (Dial@answerOnBridge + audioUrl, AMD, Play@digits, Number@url whisper, REST coaching).
5. **Conference nesting.** Plivo `<Conference>` is a top-level verb; Telnyx `<Conference>` is a noun inside `<Dial>`.
6. **Two signature schemes.** Voice and audio-stream WebSocket requests carry `X-Plivo-Signature-V3` (HMAC-SHA256 over URL + sorted POST params + nonce); messaging and Verify carry `X-Plivo-Signature-V2` (HMAC-SHA256 over URL + nonce, body not covered). Both have `-Ma-` variants signed with the main-account token. Telnyx uses Ed25519 over `{timestamp}|{raw body}`.
7. **Payload shape.** Plivo sends form fields by POST or GET (per `*_method`) for voice and messaging. TeXML stays form-encoded (CallUUID becomes CallSid), but Telnyx messaging is JSON POST only, so GET-based message handlers must change.
8. **Bulk sends.** Both the Call API (`to` with `<`, up to 1000) and the Message API (`dst` with `<`) fan out one request to many destinations; Telnyx needs one request per destination.
9. **Applications combine voice and messaging.** A Plivo application holds answer, hangup, fallback and message URLs and is assigned to numbers; on Telnyx it splits into a TeXML application (connection_id) and a messaging profile.
10. **SDK naming.** All current server SDKs are named `plivo` (npm, PyPI, RubyGems), `com.plivo:plivo-java`, `github.com/plivo/plivo-go/v7`, `Plivo` (NuGet), `plivo/plivo-php` (older Packagist alias `plivo/php-sdk`). SDKs read `PLIVO_AUTH_ID` / `PLIVO_AUTH_TOKEN`. Legacy code may use `plivo.RestAPI`, a top-level `plivoxml` module, `com.plivo.helper.*` (still in the docs' Java signature sample) or `Plivo\RestAPI`.
11. **Stream SDK naming is inconsistent in Plivo's own docs.** Install `plivo-stream-sdk-node` but import `@plivo/plivo-stream-sdk` (not on npm); install `plivo-stream` (not on PyPI) while PyPI has `plivo-stream-sdk` (import `plivo_stream`). Detection lists all names.
12. **PHLO and Verify applications have no export API.** PHLO flows must be rebuilt by hand from the canvas; Verify application settings are console-only.
13. **Verify availability.** Plivo Verify requires a direct brand and a minimum monthly commitment, so many Plivo apps implement OTP on the Message API instead; those map to `msg.outbound.sms`.

## Gaps by severity

Blocker (no Telnyx equivalent found):

- WhatsApp voice dialing (`Dial@callType=whatsapp`, Call API `call_type=whatsapp_voice`). Keep on Plivo.
- Human transcription (`Record@transcriptionType=hybrid|manual`). Use a third-party service on downloaded recordings.

Workaround:

- `<PreAnswer>` early-media announcements; GetDigits/GetInput `retries` and `redirect=false`; separate first-digit, inter-digit and total input timers; `<Wait>` silence/beep detection in XML.
- Custom SIP headers from markup on dialed legs; Call API bulk destinations; `machine_detection=hangup`; live-call Speak/Play/DTMF without Call Control.
- Conference digits events, deaf control, custom enter/exit sounds; MultiPartyCall roles and per-role hold music.
- Default 8 kHz L16 stream format; sending DTMF over the stream WebSocket.
- Message API multi-destination sends; Powerpack number-type priority with short code fallback.
- XML replies to inbound SMS; 10DLC/TFV registrations that must be shared or re-registered.
- Verify per-request code length/locale/brand name; Fraud Shield; Android app hash.
- Zentrunk per-trunk CPS; digest auth towards the customer PBX.

Cosmetic:

- WOMAN/MAN voices in non-English languages; dialMusic XML ringback; hang-up-all; millisecond recording timestamps; media_ids; async API mode; preformatted lookup strings; short Zentrunk passwords.

## Open questions (top)

1. `<Wait>` semantics: the routing page says Wait plays hold music unless `silence="true"`, while the machine-detection guide uses `silence="true" minSilence` to end the wait on silence. Resolve before mapping Wait to Pause.
2. Plivo `speechModel` values (default, command_and_search, phone_call) vs Telnyx `transcriptionEngine`/`model`; whether TeXML Say accepts SSML.
3. Whether the Call Control AMD config mapping for Plivo's advanced AMD parameters behaves equivalently, and which of `machine_detection_time` / `machine_detection_answer_time` Plivo honours.
4. Plivo recording retention (record page says deleted after 30 days; Recordings API says free 90 days, then billed).
5. Telnyx DialCallStatus values, partial speech result fields, custom SIP headers on TeXML Dial, active-call listing endpoint.
6. Telnyx validity_period_secs units; geomatch state fallback; 10DLC campaignBuilder field names per Plivo attribute.
7. Plivo inbound message encoding (form vs JSON) and the full inbound parameter list.
8. Zentrunk list endpoints for IP ACLs, credentials lists and origination URIs; Telnyx termination hosts and REFER support.
9. Plivo Verify wrong-OTP error body; Telnyx code reuse across channels and attempt limits.
10. Telnyx inbound CNAM equivalent for Plivo `cnam_lookup_result`.

All open questions are repeated in the `open_questions` list of the relevant YAML file.
