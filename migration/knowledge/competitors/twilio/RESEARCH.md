# Twilio research notes

Verified on 2026-12-07 against twilio.com/docs and developers.telnyx.com.

## Method

- The legacy references in `skills/telnyx-twilio-migration/references/` were used only as a lead list. Every mapping here was re-checked on live pages.
- The TwiML and TeXML verb pages were fetched as raw Markdown (`<url>.md`), so the attribute tables, defaults and ranges are exact. Telnyx callback field names come from the example payloads in `https://developers.telnyx.com/data/webhook-events.json`.
- Messaging, Verify, Lookup, SIP, TaskRouter and platform pages were read through a summarising fetcher. Load-bearing values (units, defaults, limits) should be spot-checked by hand before they are hard-coded into a plan.
- Anything that could not be confirmed is listed under `open_questions` in the YAML files and below. None of it is stated as fact in a mapping.

## Files

| File | Mappings | Parameters | Gaps |
|---|---|---|---|
| detection.yaml | n/a | 7 SDK ecosystems, 11 console_config entries | n/a |
| programmable-voice.yaml | 9 | 144 | 17 |
| messaging.yaml | 4 | 59 | 6 |
| verify.yaml | 1 | 21 | 4 |
| lookup.yaml | 1 | 16 | 2 |
| sip-trunking.yaml | 1 | 17 | 3 |
| taskrouter.yaml | 1 | 9 | 3 |
| platform.yaml | 4 | 32 | 2 |

Totals: 21 mappings, 298 parameter rows, 37 gaps. Counts come from the YAML files themselves.

## Sources opened

**Twilio**
- TwiML voice: `/docs/voice/twiml/{say,play,pause,gather,redirect,hangup,reject,record,dial,number,sip,client,conference,queue,enqueue,leave,refer,stream,connect,transcription}`
- Voice REST: `/docs/voice/api/{call-resource,conference-resource,conference-participant-resource,queue-resource,member-resource,recording,stream-resource}`, `/docs/voice/answering-machine-detection`, `/docs/voice/media-streams/websocket-messages`
- Messaging: `/docs/messaging/api/{message-resource,service-resource,tollfree-verification-resource}`, `/docs/messaging/guides/{track-outbound-message-status,webhook-request}`, `/docs/messaging/twiml`, `/docs/messaging/tutorials/advanced-opt-out`, `/docs/messaging/compliance/a2p-10dlc/onboarding-isv-api`
- Verify: `/docs/verify/api/{service,verification,verification-check}`
- Lookup: `/docs/lookup/v2-api`, plus the `line-type-intelligence` and `caller-name` subpages
- SIP trunking: `/docs/sip-trunking`, `/docs/sip-trunking/api/{trunk-resource,originationurl-resource}`. The recording-resource page returned 404.
- TaskRouter: `/docs/taskrouter/api/{workflow,reservations}`, `/docs/taskrouter/{workflow-configuration,handle-assignment-callbacks}`
- Platform:
  - `/docs/libraries`, `/docs/usage/{requests-to-twilio,api,security}`
  - `/docs/usage/webhooks/{webhooks-security,webhooks-connection-overrides,voice-webhooks,getting-started-twilio-webhooks}`
  - `/docs/iam/api-keys`, `/docs/global-infrastructure/{edge-locations,using-the-twilio-rest-api-in-a-non-us-region}`
  - `/docs/studio/rest-api/v2/flow`, `/docs/usage/api/applications`
  - `/docs/serverless/api/resource/function-version/function-version-content`, `/docs/serverless/twiml-bins/testing/programmatic`, `/docs/labs/serverless-toolkit/configuration`
  - `/docs/phone-numbers/api/{incomingphonenumber-resource,availablephonenumberlocal-resource}`
- GitHub:
  - The READMEs of twilio-node, -python, -ruby, -java, -go, -csharp and -php
  - twilio-node `src/index.ts` and `src/base/BaseTwilio.ts`
  - twilio-python `request_validator.py`
  - twilio-labs/twilio-aspnet and serverless-toolkit
  - `twilio/twilio-oai` spec `servers[].url`
- Package versions from registry.npmjs.org and api.nuget.org

**Telnyx (developers.telnyx.com)**
- TeXML verbs: `/docs/voice/programmable-voice/texml-verbs/{say,play,pause,gather,redirect,hangup,reject,record,dial,conference,enqueue,leave,refer,stream,connect,start,stop,transcription,aiassistant,conversationrelay,pay,siprec}`. The standalone `number`, `sip`, `client` and `queue` pages return 404; their attributes are documented on the Dial page.
- Compatibility and guides:
  - `/docs/voice/programmable-voice/{texml-twiml-compatibility,media-streaming,texml-answering-machine,answering-machine-detection,texml-instruction-fetching,voice-api-webhooks,queueing-calls}`
  - `/docs/voice/texml/rest-api/{queues,recordings}`
- TeXML REST:
  - `/api-reference/texml-rest-commands/{initiate-an-outbound-call,update-call,fetch-a-call,create-a-new-queue,list-queue-resources}`
  - `/api-reference/texml-rest-commands/{dial-a-new-conference-participant,update-a-conference-participant,update-a-conference-resource}`
  - `/api-reference/texml-rest-commands/{start-streaming-media-from-a-call,update-streaming-on-a-call}`
  - `/api-reference/texml-rest-commands/{fetch-multiple-recording-resources,fetch-recording-resource,delete-recording-resource,request-recording-for-a-call,update-recording-on-a-call}`
- Call Control:
  - `/api-reference/call-commands/{dial,enqueue-call,remove-call-from-a-queue,bridge-calls,streaming-start,transcription-start}`
  - `/api-reference/conference-commands/{join-a-conference,mute-conference-participants,hold-conference-participants,update-conference-participant}`
  - `/api-reference/call-recordings/retrieve-a-call-recording`
- Messaging:
  - `/api-reference/messages/{send-a-message,send-a-message-using-number-pool,cancel-a-scheduled-message}`
  - `/docs/messaging/messages/{schedule-message,send-receive-mms,receiving-webhooks,advanced-opt-in-out,short-code,send-an-rcs-message}`
  - `/api-reference/messaging-profiles/create-a-messaging-profile`, `/api-reference/opt-out-management/list-opt-outs`
  - `/docs/messaging/10dlc/quickstart`, `/api-reference/phone-number-campaigns/create-new-phone-number-campaign`, `/api-reference/campaign/accept-shared-campaign`
  - `/api-reference/verification-requests/submit-verification-request`, `/api-reference/whatsapp-messaging/send-a-whatsapp-message`
  - support.telnyx.com article 6339158 (bringing campaigns to Telnyx)
- Verify: `/api/verify/create-verify-profile`, `/api-reference/verify/trigger-{sms,call,whatsapp,flash-call}-verification`, `/api/verify/verify-verification-code-by-phone-number`
- Lookup: `/api-reference/number-lookup/lookup-phone-number-data`
- SIP: `/api-reference/{credential-connections,ip-connections,fqdn-connections}/create-*`, `/api-reference/{fqdns,ips}/create-*`, `/api-reference/outbound-voice-profiles/create-an-outbound-voice-profile`
- Platform:
  - `/docs/api/v2/overview`, `/development/api-fundamentals/webhooks/receiving-webhooks`, `/docs/development/sdk/{node,python}/webhooks`
  - `/api-reference/callbacks/texml-call-completed`
  - `/api-reference/phone-number-search/list-available-phone-numbers`, `/api-reference/phone-number-orders/create-a-number-order`, `/api-reference/phone-numbers/update-a-phone-number`
  - `/api-reference/number-settings/update-the-messaging-profile-andor-messaging-product-of-a-phone-number`, `/api-reference/porting-orders/create-a-porting-order`
  - The team-telnyx/telnyx-node README
- `/docs/voice/webrtc/use-cases/contact-center` (confirms there is no managed routing product)

## Notable findings: behaviour differences the agent must preserve

1. **AMD timeout units.** Twilio `MachineDetectionTimeout` is in seconds (default 30). Telnyx uses milliseconds (500-60000). A value copied unchanged becomes 1000x shorter. The AMD threshold defaults also differ: 2400/1200/5000 on Twilio against 3500/800/3500 on Telnyx.
2. **Record defaults.** Telnyx `<Record>` has these defaults:
   - It never stops on silence (`timeout` 0, against Twilio's 5 s), and silence detection uses billed transcription.
   - It records dual channel (Twilio is mono).
   - It does not trim (Twilio trims silence).
   - Recording URLs expire 10 minutes after the call ends.
   - Conference `trim` also defaults to `do-not-trim`.
3. **Outbound call timeout.** The default drops from 60 to 30 s, and TeXML caps it at 120 s. Call Control allows up to 600 s.
4. **Dial ringback.** Telnyx `ringTone` defaults to `us`, where Twilio passes through the carrier's ringback. Telnyx `timeLimit` must be at least 60, `timeout` must be 5-120, and `callerId` must be E.164.
5. **No default hold music.** Telnyx sets no default `waitUrl` on `<Enqueue>` or `<Conference>`.
6. **IDs change format.** CallSid becomes a `v3:` call control id, AccountSid is a Telnyx UUID and ApplicationSid is numeric. Code that validates SIDs breaks.
7. **Multi-value parameters.** StatusCallbackEvent is a space-separated string on Telnyx REST, not repeated parameters.
8. **Media Streams.** Field names change from camelCase to snake_case. The encoding string changes from `audio/x-mulaw` to `PCMU`, and timestamps change from milliseconds to RTP clock units. Bidirectional `mp3` mode (the Telnyx default) expects whole MP3 files, so Twilio-style raw audio needs `bidirectionalMode="rtp"`. Telnyx allows one stream per call.
9. **Messaging replies.** There is no TwiML `<Message>` reply. Replies become outbound API calls. Telnyx webhooks are JSON with Ed25519 signatures, get few retries, and must be acknowledged within 10 s.
10. **Messaging profile.** `whitelisted_destinations` is required. Opt-outs apply profile-wide. Scheduling is limited to 5 days. `validity_period_secs` may be in milliseconds.
11. **Verify defaults.** The Telnyx code length defaults to 5 and the timeout to 300 s; Twilio uses a fixed 10 minutes. Telnyx returns `approved`→`accepted`, and a wrong code returns `rejected` instead of a still-pending status.
12. **Lookup line types.** `fixedVoip` and `nonFixedVoip` both collapse to `voip`. Value strings contain spaces (`fixed line`, `toll free`).
13. **Webhook signatures.** Twilio signs with HMAC-SHA1 over URL plus parameters, keyed by the auth token. Telnyx signs with Ed25519 over `timestamp|raw body` using a public key, so handlers need the raw body.

## Gaps by severity

**Blocker**
- **TaskRouter and Flex:** workspaces, workflows, workers, reservations, multichannel tasks and `<Enqueue workflowSid>`. Telnyx has no routing engine.
- **`<Dial><Client>`:** Twilio Voice SDK users need the Telnyx WebRTC SDK. The `<Sip>` URI used to reach a credential is unconfirmed.
- **`<Dial><Application>`, `<Dial><WhatsApp>`, `<Connect><VirtualAgent>` and `<Connect><Room>`.**
- **Verify:** the Email, TOTP, Push, Passkeys and SNA channels, and PSD2 Amount/Payee.
- **Lookup packages:** sim_swap, call_forwarding, line_status, reassigned_number, sms_pumping_risk, identity_match and pre_fill.
- **10DLC campaigns where Twilio is the CSP:** campaign sharing is documented only for customers who are their own CSP.
- **Opt-out list migration:** no Telnyx import API was found.

**Workaround**
- **Gather:** `speechTimeout="auto"`, `actionOnEmptyResult`, per-verb `method`, and the `speechModel` value translation.
- **Say voices:** Google.* and Polly Generative voices.
- **Conference:** the mute/hold/modify/announcement events, participant flags in callbacks, and the `coach` attribute on the verb.
- **Queues:** dequeue through the Queue Members API is undocumented, and `QueueResult` is undocumented.
- **Real-time transcription:** REST start/stop is not supported.
- **Messaging:** scheduling beyond 5 days, Content API templates, TwiML replies, and toll-free verification resubmission.
- **SIP trunking:** weighted origination beyond 3 targets, the `DisasterRecoveryUrl` fallback, and inbound trunk recording.
- **Platform:** TeXML instruction-fetch signing is unconfirmed, so protect those URLs another way meanwhile.

**Cosmetic**
- `jitterBufferSize`, conference `region`, `callReason`, `byoc`, message geo fields (FromCity and similar), `MaxPrice`, `ProvideFeedback` and `national_format` formatting.

## Corrections to the legacy references

- `texml-verbs.md`: the Record and Dial defaults match the live pages. The `<Client>` workaround (`sip:USERNAME@sip.telnyx.com`) is not verified.
- `messaging-migration.md`:
  - It says "MMS max 1 MB". The API reference says up to 10 media files and 5 MiB combined; the MMS guide gives carrier limits of 1 MB for images and 600 KB for other media.
  - It says Twilio has no per-number webhooks. Twilio does: `UseInboundWebhookOnNumber`.
  - Its claims that Telnyx ignores the webhook response body and sends no cookies are not documented anywhere.
- `product-mapping.md` / `unsupported-products.md`:
  - Pay: the Telnyx docs contradict each other. `pay.md` documents `<Pay>`, but the compatibility page lists it as TwiML only.
  - TaskRouter, Studio and Flex having no equivalent is correct.

## Open questions (top first)

1. Are TeXML instruction fetches signed (`telnyx-signature-ed25519`), and over which bytes for form-encoded bodies? This decides how `validateRequest` is replaced.
2. Does `client.webhooks.unwrap` in telnyx-node accept the headers Telnyx actually sends? A third-party report says it expects Standard Webhooks headers.
3. Telnyx `<Number machineDetectionTimeout>` default: the Dial page says 3500 ms, the outbound-call API says 30000 ms.
4. Does the TeXML Queue Members API (`/Queues/{sid}/Members[/Front]`) exist? The compatibility page says yes, but the queues guide does not document it.
5. Is `<Pay>` supported in production TeXML?
6. Is `validity_period_secs` in seconds or in milliseconds?
7. Can Twilio-as-CSP 10DLC campaigns and existing toll-free verifications be transferred? Is there an opt-out import API?
8. Payload schemas for the TeXML queue, transcription, AMD and hangup callbacks. The reference pages are empty; Telnyx's OpenAPI spec on GitHub would settle this.
9. Telnyx `DialCallStatus` values, `DialBridged`, Record-action `Digits`, Gather no-input behaviour, and SSML support in `<Say>`.
10. Is `<Connect><Stream>` bidirectional by default? Does ConversationRelay's WebSocket protocol match Twilio's?
11. Webhook retry counts (pages say 2 or 3 per URL) and what `meta.attempt` means.
12. Telnyx Verify max attempts, verify-by-id, and the state of a verification after it is accepted.
