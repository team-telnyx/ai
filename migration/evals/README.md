# Evals

The evals measure whether `telnyx-migrate` gives customers accurate plans. Run them on every change to the knowledge base, the classify prompt, or the CLI.

## Fixtures

Each folder in `fixtures/` is a small, realistic app plus its expected answers:

```
fixtures/<name>/
  app/            the codebase that gets scanned (never shown the answers)
  expected.json   providers and files the scan must find, and the golden flows.json
```

| Fixture | What it covers |
| --- | --- |
| `twilio-node-ivr` | Express IVR with speech and DTMF, forwarding, voicemail, dual-channel recording, signature validation |
| `twilio-python-sms` | Flask SMS with a Messaging Service, MMS, status callbacks, keyword replies and opt-out |
| `twilio-python-verify` | FastAPI one-time codes with Verify, plus Lookup line-type checks |
| `twilio-node-contact-center` | Fastify queue, agent dequeue, moderated conference, outbound calls with answering-machine detection |
| `mixed-twilio-vapi` | Twilio media stream to an in-house pipeline, and a Vapi outbound assistant with a tool |

To add a fixture, write the app, then write `expected.json` by hand from what the code really does.

## Metrics

`npm run eval` reports, per fixture:

- **Scan:** recall and precision for providers and for files with provider signals.
- **Knowledge coverage:** for the golden flows, how many have a Telnyx target, how many have a competitor mapping, how many of the parameters in use are mapped, and how many blocker gaps apply.
- **Classification** (when candidates exist): precision, recall, F1 and parameter recall of an agent's `flows.json` against the golden one (parameters on missed golden flows count as not found). A candidate flow matches a golden flow when the competitor and flow type agree and they share a file.

It also writes the plan each fixture would produce to `evals/.out/<fixture>/`, so people can read exactly what a customer would get.

## Measuring an agent

`evals/classify.sh <fixture> [label]` copies the fixture's `app/` into a temporary folder, runs `scan`, asks a coding agent to follow `CLASSIFY_PROMPT.md`, and saves the resulting `flows.json` to `evals/.out/candidates/<fixture>/<label>.json`. The next `npm run eval` scores it.

The agent defaults to Claude Code (`claude -p`) limited to file tools. Set `AGENT_CMD` to try another agent; it must read the prompt on stdin and work in the current folder.

```bash
npm run build
evals/classify.sh twilio-node-ivr claude
AGENT_CMD="codex exec --full-auto -" evals/classify.sh twilio-node-ivr codex
npm run eval
```

Run each fixture with two or three agents before changing the classify prompt, so you can tell whether a change helps every agent or just one.

## Public repos

`evals/corpus/corpus.json` pins 32 public GitHub repos by commit, chosen for variety: Twilio, Vonage, Plivo, Bandwidth, SignalWire, Sinch, Vapi and ElevenLabs; JavaScript/TypeScript, Python, Ruby, Java, Kotlin, Go, C#, PHP, Swift and Android; sample apps, libraries and real products. Each repo is labelled by hand with its providers and flows (main file paths and notable parameters), with notes where the label is a judgement call.

```bash
evals/corpus/fetch.sh        # clones each repo at its commit into evals/.corpus/ (gitignored)
npm run eval:corpus          # providers, labelled files flagged, knowledge coverage
```

Benchmark on 2026-12-08 (32 repos, Claude Sonnet as the customer's agent, one run each, file reads only): every `flows.json` validated and planned; flow-type recall 96%, F1 91%; instance F1 83%; 27 open items across the 32 plans. Provider detection 48 of 48 with no false providers; 86% of hand-labelled flow files flagged by the scan.

The repos are third-party code: they are read locally and never committed. To score an agent's classification, save its `flows.json` as `evals/.out/corpus-candidates/<id>/<label>.json`; golden flows are built from the labels, and labelled parameters match by name only.

## End to end: does the plan produce working code?

`evals/e2e/run.sh <fixture>` copies a fixture app, writes its golden `flows.json` and runs `plan` (so only the migration step is tested), then has a coding agent follow `AGENT_PROMPT.md` unattended (the instruction is in `evals/e2e/INSTRUCTION.md`; decisions go to `MIGRATION_NOTES.md`). `evals/e2e/check.ts` then checks the result:

- a re-scan finds no competitor usage (packages, imports, hosts, markup, env vars);
- the Telnyx SDK is a dependency and every source file parses;
- fixture checks in `evals/e2e/checks/<fixture>.ts` install and start the app with a generated Ed25519 test key and replay signed Telnyx webhooks. The IVR check posts form-encoded TeXML callbacks and expects the right `<Gather>`, `<Dial>`, `<Record>` and `<Hangup>`; the SMS check points the SDK at a local mock API with `TELNYX_BASE_URL` and checks the messages the app sends.

```bash
npm run build
evals/e2e/run.sh twilio-node-ivr                        # agent = Claude Code by default
AGENT_CMD="codex exec --full-auto -" evals/e2e/run.sh twilio-python-sms
SKIP_AGENT=1 evals/e2e/run.sh twilio-node-ivr /tmp/ivr  # prepare only; then npx tsx evals/e2e/check.ts twilio-node-ivr /tmp/ivr
```

Results with Claude Sonnet as the migrating agent (one run each, 2026-12-08): IVR 12/12, SMS 11/11, Verify 10/10, contact center 12/12 (queues, conferences, outbound call with AMD; also checks that no Twilio-hosted hold music is left), Twilio + Vapi 10/10 (media stream TeXML, signed webhook tool, outbound AI assistant call). Re-run on 2026-12-08 after the overnight knowledge changes (Sonnet, fresh sandboxes): IVR 12/12, SMS 11/11, Verify 10/10, contact center 12/12, Twilio + Vapi 10/10. Third run on 2026-12-08 after the planner started reading flow files and 844 mapping rows gained a `difference` (Sonnet, fresh sandboxes): IVR 12/12, SMS 11/11, Verify 10/10, Twilio + Vapi 10/10; contact center 11/12 at first (the agent passed telnyx-node `texml.accounts.calls.calls` fields flat with `as any`, sending an empty body), 12/12 after the plan documented the `{ body: {...} }` wrapper. Final check after the round 5-7 rule and knowledge changes: IVR 12/12, contact center 12/12. Node checks also redirect any direct call to api.telnyx.com to the mock (migrated code may call the REST API without the SDK), so no check reaches real Telnyx. With Claude Haiku as the migrating agent: IVR 12/12, SMS 11/11 (it sent through the number-pool endpoint, which the check accepts). Where a migration adds a shared secret on top of signatures (a URL token for TeXML fetches, a header on tool calls), the checks supply it the way the app's MIGRATION_NOTES.md describes. Unmigrated apps score 3/12, 4/11 and 2/5, so the checks discriminate. The Verify check drives the FastAPI router in-process against a mock API that reports one number as VoIP and accepts one code. Runtime checks need network access for `npm install` / `pip install`.

## Real repos, migrated and reviewed

`evals/real/prepare.sh <corpus-id> <candidate-label> <workdir>` copies a pinned public repo, writes a saved classification, runs `plan` and commits a baseline. A coding agent then follows `AGENT_PROMPT.md` unattended, and the diff is checked statically (re-scan for leftovers, parse) and reviewed by a separate agent against the Telnyx SDK source and docs. The repo's own code and tests are not run here (running third-party code needs a sandbox and explicit approval).

Results on 2026-12-08 (Claude Sonnet migrating, Sonnet reviewing):

| Repo | Round 1 | What the review traced to the plan | Round 2 after fixing the knowledge base |
| --- | --- | --- | --- |
| jazzband/django-two-factor-auth (Twilio SMS + voice 2FA gateway) | Works after small fixes: every call would fail | Twilio `calls.create` options (`UrlMethod`, `Timeout`) were mapped onto the connection-scoped TeXML endpoint, which only takes From/To/Url/Method/Texml | Call code correct on the account-scoped endpoint (the reviewer's claim that snake_case body keys are not aliased was checked against telnyx-python 4.193 and is wrong); minor items left |
| healthchecks/healthchecks (Twilio SMS, WhatsApp, voice alerts over raw HTTP) | Works after small fixes: call status callback and timeout dropped | Same endpoint mix-up; an SMS `StatusCallback` matched a WebRTC row | Every outbound request and webhook matches the spec; minor items (a ring timeout the agent skipped, invalid-number codes, now mapped in the plan) |

Each finding the reviews traced to the plan was fixed in the knowledge base or planner the same night: endpoint-specific call parameters, same-area parameter fallback, a fail-closed rule for TeXML routes, the client-free Python verifier, TeXML `<Say language>` needing `voice="alice"`, and invalid-number error codes.

Round 3, two more repos (Sonnet migrating, Opus reviewing):

| Repo | Result | What the review traced to the plan (fixed) | Agent mistakes |
| --- | --- | --- | --- |
| openai/openai-realtime-twilio-demo (Node: TwiML `<Connect><Stream>` to OpenAI Realtime, number routing) | Call path matches the Telnyx stream protocol (frames, `stream_id`, bidirectional PCMU, signed handshake, fail-closed `/twiml`); would not compile under strict TS | Webhook snippets passed Express `req.headers` where the SDK wants `Record<string, string>`; `media.timestamp` is RTP clock units, not ms (barge-in truncation off by 8x); bare `ws.close()` makes Telnyx reconnect; reconnect race on per-stream state; TeXML app update needs `friendly_name` | Nested `page: { size }` instead of `'page[size]'` |
| target/goalert (Go, raw HTTP: SMS, voice alerts with Gather, number lookup) | SMS, delivery status, inbound replies, lookup and signature checks correct; outbound voice would fail | The account-scoped TeXML Calls response has no call SID, so placed calls were reported failed and retried; Twilio `Direction` is not sent by TeXML, so outbound keypresses were rejected | Messaging profile ID still validated as a Twilio `MG` SID; Twilio error codes kept; per-carrier overrides keyed on Twilio carrier names; mock and tests not updated |

The Go tree parses (`gofmt -e`). The TypeScript errors were found by reading the telnyx-node 7.33 type declarations; `tsc` was not run.

Round 4, the same two repos re-migrated from fresh plans after the round-3 fixes (Sonnet migrating, Opus reviewing):

| Repo | Round 3 | Round 4 | What the review still traced to the plan (fixed) |
| --- | --- | --- | --- |
| openai-realtime-twilio-demo | Call path right; strict-TS errors; barge-in timing 8x off; bare closes | "Would probably work on a real call." Timestamps converted from RTP units, reconnects keyed by `stream_id`, closes use 1000, `friendly_name` sent on TeXML app update, handshake and `/twiml` verified. One TS error left: `page: { size }` (the plan was generated minutes before the pagination fix landed) | Reconnects kept the socket but not the OpenAI session (now: keep downstream sessions for a grace period); hand-configured TeXML URLs need the token |
| goalert | SMS right; outbound voice broken (no SID, `Direction`) | No compile problems found by reading; every listed flow matches Telnyx, including outbound voice tracked without a SID and outbound calls marked by its own query parameter | `SequenceNumber` had no mapping row (it is sent); carrier-name keyed overrides need re-keying |

Between rounds 3 and 4 the planner started reading each flow's files to surface known differences for fields the code reads, and 844 mapping rows got an explicit `difference` (each written only from its row's notes), so they reach the agent even when the classifier does not record the parameter.

Round 5, client calling apps (Sonnet migrating, Opus reviewing against the Telnyx WebRTC SDK sources: JS, iOS, Android, Flutter, React Native):

| Repo | Result | Traced to the plan (fixed) | Agent mistakes |
| --- | --- | --- | --- |
| extrawest/Vapi-personal-voice-assistant (Flutter + Node tool backend) | Backend tool webhooks correct (raw-body Ed25519 check, flat arguments); Flutter wrapper would not compile | No Flutter SDK version or API details (it pinned ^3.0.0; current is 4.5.2); the Vapi rows still said tool calls were unsigned while the AI target said they are signed (docs: every webhook tool call is signed) | `SocketMethod.error`, `endCall(id)`, nullable headers, unassigned `late onSocketErrorReceived` |
| twilio/voice-quickstart-android (Java + FCM + ConnectionService) | Push flow, call ids, token minting correct; four compile errors | No Android package paths or JitPack coordinates (three of the four errors were guessed imports); Java repos did not get the Kotlin client snippet | A Java syntax error, `onDestroy()` instead of `disconnect()`, login retry and hold-state bugs |
| twilio/voice-quickstart-ios (8 iOS apps + Node servers) | The one ported app compiles against TelnyxRTC by reading (all ten delegate methods exact); token server and TeXML routes correct | No `pushEnvironment`, no Xcode package swap step, no rule that every repeated app must be migrated | Ported 1 of 8 apps (4 of the skips unjustified); CallKit end path and push-state bugs |

All three plan gaps were fixed the same morning: install lines, imports and API pitfalls per platform (verified in the SDK sources), the Kotlin snippet for Java repos, and a rule that a task is done only when every listed location is.

Round 6, the Flutter and Android apps re-migrated from fresh plans:

- **Vapi Flutter app:** pins `telnyx_webrtc ^4.5.2`; every round-5 compile error is gone (no `SocketMethod.error`, `endCall()` without arguments, non-null `customHeaders`, `onSocketErrorReceived` assigned); all import paths exist in the SDK.
- **Android quickstart, first re-run:** the agent ported only the servers and left the whole client on Twilio, citing the Kotlin default-argument note as a reason. The plan now says a Kotlin bridge is the expected path and that not being able to compile is not a reason to skip a location.
- **Android quickstart, second re-run:** the whole client is ported through a Kotlin bridge module used by all three app modules; only the custom audio device example is left (no Telnyx equivalent, as the plan says). All round-5 compile errors are gone; one new one (the bridge used the SDK's internal `calls` map) is now covered in the plan (`getActiveCalls()`).

Round 7, Ruby, PHP and C# (Sonnet migrating; Opus or a direct source check reviewing against telnyx-ruby 5.177, telnyx-php 7.111, the OpenAPI spec and BouncyCastle):

| Repo | Result | Traced to the plan (fixed) |
| --- | --- | --- |
| rubyforgood/casa (Rails, Twilio SMS) | Every SDK call matches telnyx-ruby 5.177 (`Client.new(api_key:)`, `messages.send_`, `balance.retrieve`, `Telnyx::Errors::Error`); outbound SMS, credential check and specs rewritten | None found |
| laravel/vonage-notification-channel (PHP package) | Runtime send path matches telnyx-php 7.111 exactly; tests mock a final service and could not pass | No SDK version (agent guessed `^6.0`; install lines now pin current versions for every language); no PHP testing guidance; Vonage `text` mapped to `gsm7`, which rejects unencodable text |
| Bandwidth-Samples/voice-gather-csharp (ASP.NET, BXML gather) | "Should work as written": TeXML call, Gather, signature check (BouncyCastle Ed25519) and raw-body handling all verified | `disconnectUrl` mapped to `StatusCallback`, which only the account-scoped endpoint takes; `<Gather>` has no `method` attribute (the app's method applies) |

Round 8, the iOS quickstart re-migrated from a fresh plan: all 8 apps ported (was 1), including SwiftUI, LiveCommunicationKit and the Objective-C app through an `@objc` Swift bridge. By reading, every app implements all ten `TxClientDelegate` methods exactly and every TelnyxRTC 4.2.4 call matches; `pushEnvironment`, `endCallFromCallkit` and idempotent end handling are all in place. Remaining: Xcode project package swaps (listed for a human, as the plan says) and one push edge case (a call ending before its INVITE) now covered in the plan.
