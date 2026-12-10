# Changelog — @telnyx/agent-cli

## 0.7.0 - 2026-12-10

### Added

- AI sandbox commands: create, list, get, wait for, terminate and read logs and metrics of GPU sandboxes, and run, get, list and kill execs in them (#673).
- `whatsapp-templates --get`, `--update` and `--delete` manage one WhatsApp template by ID (#657).
- `edge-doctor` detects Telnyx Edge CLI v0.8 sandbox, private-network, tunnel, ingress, SQL import and self-update support, and the Edge Compute guide covers them (#656).
- Email template commands: create, get, list, update, delete and render (#638).
- Voice clone commands: list, create, update, delete, upload and download a sample (#637).
- AI assistant evaluation tests, test suites and version controls, and AI conversation message inspection (#622).
- AI memory commands: namespaces, profile ingest, remember, recall and summary, and write-operation status (#621).
- AI collection lifecycle: create, get, list, update and delete RAG collections and manage their sources (#620).
- AI tool and AI MCP server commands, plus `add-ai-assistant-tool` and `remove-ai-assistant-tool` (#618).
- Agent Gateway commands: create, list, get and delete gateways, list their models, and manage their APIs and MCP servers (#617).
- `tts` takes `--voice-speed`, `--response-format` and `--sampling-rate` for Telnyx voices (#553).
- `create-ai-assistant` and `update-ai-assistant` take `--insight-model` and `--pii-redaction` (#552).
- `send-sms --idempotency-key` and `send-group-mms --idempotency-key` make message sends safe to retry (#550).

### Changed

- Bundles Telnyx Go CLI v0.40.0 (was v0.32.0), with its pinned `checksums.txt` digest. Install refreshes an older bundled binary, and a `telnyx` on `PATH` older than v0.40.0 no longer stops the download.

### Fixed

- `list-agent-gateways --max-items` now limits the results. The Go CLI ignores the flag for raw output, so the limit is applied to the returned page.

## 0.6.1 - 2026-12-08

### Changed

- Installs no longer download TypeScript tooling; the CLI ships compiled JavaScript.
- The README explains how to allow the Telnyx CLI download on npm 12 and later, which blocks dependency install scripts by default.

## 0.6.0 - 2026-12-08

### Upgrading from 0.5.x

- No commands were removed or renamed, and JSON output fields are unchanged. `fund-account` gains `--sign` and `--wallet-key-stdin`; its help text, quote output and error messages changed. The `send-group-mms` note text no longer ends with an internal reference.
- **Install fails if the Telnyx CLI download doesn't match its pinned checksum.** Before, the archive wasn't verified. An existing bundled binary is kept unchanged. If you install behind a proxy that rewrites downloads, or mirror the release yourself, set `TELNYX_AGENT_CLI_SKIP_DOWNLOAD=1` and put a compatible `telnyx` on your `PATH`.
- **`fund-account`:** prefer `--sign` with `TELNYX_WALLET_PRIVATE_KEY`, or `--wallet-key-stdin`. `--wallet-key` still works and now prints a warning.

### Security

- **Install verifies the Telnyx CLI download.** Postinstall checks the release's `checksums.txt` against a SHA-256 digest pinned in the package, then checks the archive against that file. A mismatch deletes the download and fails the install with an error. A network failure still only warns.
- **Postinstall no longer shells out to `tar`, `unzip` or `rm`.** Extraction uses Node's `zlib`, so it works on Windows without extra tools. `curl` is still used when present (it honours proxy settings); otherwise Node's `fetch`.
- **`fund-account` no longer needs the private key on the command line.** Use `--sign` to sign with `TELNYX_WALLET_PRIVATE_KEY`, or `--wallet-key-stdin` to pipe the key in. `--wallet-key` still works but prints a warning. Signing stays opt-in: setting the variable alone only fetches a quote.

### Added

- `fund-account --sign` (signs with `TELNYX_WALLET_PRIVATE_KEY`) and `fund-account --wallet-key-stdin`.
- `TELNYX_AGENT_CLI_SKIP_DOWNLOAD=1` skips the Telnyx CLI download during install.
- The Telnyx CLI download retries twice and times out after 120 seconds.

## 0.5.0 - 2026-12-08

### Upgrading from 0.4.x

- **No commands or flags were removed or renamed.** Every 0.4.2 command and flag still works. The binary is still `telnyx-agent`.
- **Bundled Telnyx CLI moves from v0.24.0 to v0.32.0.** It downloads on install. If you point `TELNYX_CLI_PATH` at your own `telnyx` binary, some new flags need a newer version. In that case the command stops with an error that names the minimum version.
- **`telnyx-agent setup-ai` no longer picks a model.** New assistants get the API's default model instead of `Qwen/Qwen3-235B-A22B`. To choose a model, create the assistant with `telnyx-agent create-ai-assistant --model ...` and pass it to `setup-ai --assistant-id`.
- **`telnyx-agent whatsapp-send` payload flags are now mutually exclusive.** Passing both `--text` and `--template-name` used to send the text message. It now fails with an error.
- **JSON output is additive only.** No existing fields were removed. New fields include `sender_mode` and `messaging_profile_id` (`send-sms`), `texml_app_id` (`setup-ai`), and new `*_supported` fields (`edge-doctor`). `send-sms` omits `from` when it sends from a number pool.
- **Environment variables:** `TELNYX_FRICTION_ENDPOINT` and `TELNYX_FRICTION_ENABLED` are no longer read (see Removed). All other variables are unchanged.

### Added

81 new commands. Run `telnyx-agent <command> --help` for the flags of each one.

- **AI assistants (11):** `chat-ai-assistant`, `send-ai-assistant-sms`, `enhance-ai-assistant-instructions`, `test-ai-assistant-tool`, `trigger-ai-assistant-test-run`, `get-ai-assistant-test-run`, `list-ai-assistant-test-runs`, `create-ai-assistant-scheduled-event`, `get-ai-assistant-scheduled-event`, `list-ai-assistant-scheduled-events`, `cancel-ai-assistant-scheduled-event`
- **AI conversations (6):** `create-ai-conversation`, `get-ai-conversation`, `list-ai-conversations`, `update-ai-conversation`, `add-ai-conversation-message`, `delete-ai-conversation`
- **AI collections (1):** `search-ai-collection` (rank RAG chunks from a collection)
- **Web search and research (4):** `web-search`, `web-contents`, `web-research`, `web-research-status`
- **Voice (16):**
  - Call payments: `call-pay`
  - Call queues: `create-call-queue`, `list-call-queues`, `get-call-queue`, `list-queued-calls`, `get-queued-call`, `remove-queued-call`
  - Conferences: `create-conference`, `list-conferences`, `get-conference`, `list-conference-participants`, `conference-control`
  - Recordings: `list-call-recordings`, `get-call-recording`, `list-recording-transcriptions`, `get-recording-transcription`
- **Video rooms (8):** `list-room-sessions`, `get-room-session`, `end-room-session`, `list-room-participants`, `get-room-participant`, `kick-room-participants`, `mute-room-participants`, `unmute-room-participants`
- **Meeting Bot (12):** `create-meeting-session`, `list-meeting-sessions`, `get-meeting-session`, `end-meeting-session`, `send-meeting-chat`, `speak-in-meeting`, `stop-meeting-speaking`, `get-meeting-transcript`, `get-meeting-recordings`, `create-meeting-artifact`, `list-meeting-artifacts`, `get-meeting-artifact`
- **Email (4):** `email-send` (send now or schedule), `email-forward`, `email-reply`, `email-reply-all`
- **Fax (4):** `list-faxes`, `fax-status`, `fax-cancel`, `fax-refresh`
- **Porting and documents (10):**
  - Port-in: `activate-porting-order` (irreversible; needs `--confirm`)
  - Documents: `list-documents`, `get-document`, `upload-document`
  - Port-out: `list-portout-orders`, `get-portout-order`, `list-portout-rejection-codes`, `update-portout-status`, `create-portout-comment`, `list-portout-comments`
- **IoT (2):** `retrieve-sim-card-action`, `list-sim-card-actions`
- **Networking and credentials (3):**
  - `get-wireguard-peer-config` and `create-telephony-credential-token`. Both return secrets, so they print them only with `--json`.
  - `storage-sql-query` runs parameterized SQL against a Telnyx Storage SQL database.

New flags on existing commands:

- `send-sms`: send from a number pool (leave out `--from` and pass `--messaging-profile-id`) or from an alphanumeric sender ID. Short codes are accepted as `--from`.
- `whatsapp-send`: new payload flags `--image`, `--video`, `--audio`, `--document`, `--sticker`, `--location`, `--reaction`, `--interactive` (each takes a JSON object) and `--contacts` (a JSON array). Also `--webhook-url` and `--biz-opaque-callback-data`.
- `create-ai-assistant` / `update-ai-assistant`: repeatable `--a2a-agent`, `--clear-a2a-agents`, and `--fallback-destination`.
- `ai-chat` / `ai-anthropic-message`: data-locality controls `--region` and `--mode preferred|strict`.
- `create-messaging-profile` / `update-messaging-profile`: `--ai-opt-out-detection-enabled`.
- `call-dial`, and `call-control --action transfer`: `--route-to-mobile`.
- `call-control`: new `--action pay`. `--trigger-response` on `add-ai-assistant-messages`.
- `setup-ai`: `--assistant-id`, `--phone-number-id` (ID or E.164), and `--texml-app-id` reuse existing resources, so you can resume a partial setup.

### Changed

- `telnyx-agent capabilities` now covers the new command areas: Email, Rooms, Meeting Bot, Web Intelligence, Storage, Call Queues, Conferences, and Telephony Credentials.
- `telnyx-agent edge-doctor` now detects newer `telnyx-edge` features. These include ship-failure status, runtime and invocation logs, live log tail, OTLP log export, function and actor metrics, deployment history, bound SQL parameters, SQL export and stdin import, and custom domains. Readiness criteria are unchanged.
- `telnyx-agent setup-ai` checks resources before it creates or buys anything. It won't reassign a number that is already attached to another connection. On failure, it prints every resource ID it created, plus recovery steps.
- When a command needs a newer Telnyx CLI than the one installed, the install hint now also names the minimum version, including when the installed version can't be read.

### Fixed

- `telnyx-agent setup-ai`: phone numbers are now routed to the assistant's own TeXML app (`default_texml_app_id`). Previously they pointed at a non-existent `/v2/ai/assistants/{id}/call` URL, so inbound calls never reached the assistant. The CLI also checks that the app is active and routes to the assistant before it assigns the number. Thanks to @guillaumegay13 for diagnosing this and proposing the fix in #512.
- `telnyx-agent tts`: namespaced voice IDs (for example `Telnyx.Bayan.Amanda`) no longer fail with a 422 error. The provider is now sent only for bare voice names.
- `telnyx-agent whatsapp-send` now works with every Telnyx CLI version. It detects whether the installed CLI uses `messages whatsapp` or the older `messages send-whatsapp`.
- Validation errors in `send-sms` now follow `--json` output.
- Installation on Node.js 18 and early Node.js 20 now downloads the bundled Telnyx CLI. Previously the postinstall step needed Node.js 20.11, so on older versions Go-backed commands needed a separately installed `telnyx` on your `PATH`.

### Security

- `ethers` pins `ws` 8.21.0, which has a memory-exhaustion advisory. The CLI uses `ethers` only for offline signing in `fund-account` and never opens a WebSocket, so the advisory is not reachable. The repository's `package.json` overrides `ws` to 8.23.1 for its own installs (#706); npm does not apply that override to installed packages, so a global install still resolves `ws` 8.21.0 until `ethers` updates it.

### Removed

- The opt-in friction-reporting hook has been removed. In 0.4.2 it sent a report only when `TELNYX_FRICTION_ENDPOINT` was set, because the default endpoint was empty. The CLI now ignores `TELNYX_FRICTION_ENDPOINT` and `TELNYX_FRICTION_ENABLED`, and nothing else changes.
