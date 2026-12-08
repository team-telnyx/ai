# @telnyx/migrate

[![npm](https://img.shields.io/npm/v/@telnyx/migrate)](https://www.npmjs.com/package/@telnyx/migrate)

On npm as [`@telnyx/migrate`](https://www.npmjs.com/package/@telnyx/migrate): run it with `npx @telnyx/migrate`, no install needed.

Plan a migration to Telnyx from Twilio, Bandwidth, Plivo, SignalWire, Vonage, Sinch, Vapi or ElevenLabs, or a mix of them. `telnyx-migrate` runs on your machine and never sends your code anywhere. It produces these files:

- **`AGENT_PROMPT.md`**: a task-by-task migration plan your own coding agent follows.
- **`MIGRATION_GUIDE.md`**: a guide for the people who own the migration, covering scope, decisions needed, steps outside the code, and cutover.
- **`SETUP.md`**: `telnyx` CLI commands that create the free Telnyx configuration the flows need (Outbound Voice Profile, TeXML or Call Control application, Credential Connection and a test credential for WebRTC, messaging and Verify profiles), print the `.env` values, and undo it all. Numbers, porting and registrations stay with a person.
- **`MIGRATION_REPORT.html`**: a shareable, Telnyx-styled report for developers and executives: estimated savings, what changes, complexity, a phased plan, and decisions needed.

Telnyx doesn't edit your code. The value here is the knowledge base: reviewed mappings from each competitor's products to Telnyx, down to parameter defaults and behaviour differences.

## How it works

```
scan       →  classify             →  plan
(this CLI)    (your coding agent)     (this CLI)
inventory.json  flows.json            AGENT_PROMPT.md, MIGRATION_GUIDE.md, MIGRATION_REPORT.html, SETUP.md
```

1. **`telnyx-migrate scan`** finds where each provider is used: SDK packages, imports, API hosts, environment variable names (never values), markup such as TwiML or BXML, and webhook signature headers. It writes `telnyx-migration/inventory.json` and `telnyx-migration/CLASSIFY_PROMPT.md`.
2. **Your coding agent** follows `CLASSIFY_PROMPT.md`, reads the code, and records each flow (for example "inbound IVR with speech input") in `telnyx-migration/flows.json` using a fixed list of provider-neutral flow types.
3. **`telnyx-migrate plan`** joins those flows with the knowledge base and writes the plan. The same inputs always give the same output.

The `telnyx-migration` skill in [`skills/`](../skills/telnyx-migration/SKILL.md) walks an agent through all three steps.

## Usage

```bash
npx @telnyx/migrate scan            # in the root of the codebase
# ask your agent to follow telnyx-migration/CLASSIFY_PROMPT.md; it writes flows.json
npx @telnyx/migrate plan            # writes the report, guide and agent prompt
```

`scan` alone doesn't produce a report: `plan` and `report` need the `flows.json` your coding agent writes in the middle step.

| Option | Meaning |
| --- | --- |
| `--root <dir>` | Codebase to scan (default: current directory) |
| `--out <dir>` | Output folder (default: `<root>/telnyx-migration`) |
| `--flows <file>` | Classified flows (default: `<out>/flows.json`) |
| `--knowledge <dir>` | Use a different knowledge base folder |

`telnyx-migrate validate-knowledge` checks the knowledge base for errors.

### The shareable report

`plan` always writes `MIGRATION_REPORT.html`. It uses a fixed template (`templates/report.html` and `report.css`), so every report looks the same. Code computes every number in it.

To estimate savings from real volumes on Twilio, export your usage records (Console > Monitor > Usage, or the Usage Records API as `.json` or `.csv`) and import them; the export stays on your machine:

```bash
npx @telnyx/migrate usage --from twilio usage-records.csv   # writes telnyx-migration/usage.json
```

It sums each usage category, skips totals that would double count, scales the export to one month and lists every category it didn't use. For other providers, or to adjust the numbers, edit or add `telnyx-migration/usage.json` (or pass `--usage <file>`) with monthly volumes per provider, using the rate keys in [`knowledge/pricing/README.md`](knowledge/pricing/README.md). Re-running `usage` updates the imported keys and keeps quantities you entered by hand. The format:

```json
{
  "twilio": {
    "voice_inbound_local_per_min": 42000,
    "voice_outbound_local_per_min": 18000,
    "sms_outbound_per_segment": 120000,
    "number_local_per_month": 40
  }
}
```

Then rebuild the report:

```bash
npx @telnyx/migrate report                    # template wording, nothing leaves your machine
TELNYX_API_KEY=... npx @telnyx/migrate report --ai   # summaries written by GLM-5.3-Flash on Telnyx Inference
npx @telnyx/migrate report --ai --print-request      # show exactly what --ai would send
```

With `--ai`, the CLI makes one chat completions call to Telnyx Inference (`zai-org/GLM-5.3-Flash` by default; change it with `--model`) using your Telnyx API key. It sends only the computed facts (flow types, counts, prices, open items), never code or file paths. The model returns text for each section as JSON; the CLI escapes it into the template and keeps the template wording for any section that is missing, too long, or mentions a number that isn't in the facts. Costs use published list prices with the dates shown in the report.

### Creating the Telnyx configuration

`SETUP.md` is a script you can read and run yourself. `setup` runs the same steps for you with the standard [`telnyx` CLI](https://github.com/team-telnyx/telnyx-cli), so the CLI must be on your `PATH`:

```bash
export VOICE_URL=https://app.example.com/voice VOICE_STATUS_URL=https://app.example.com/voice/status
npx @telnyx/migrate setup             # lists what it would create; creates nothing
TELNYX_API_KEY=... npx @telnyx/migrate setup --apply
```

It reads `PREFIX` (default `migration`), `COUNTRY` (default `US`) and the webhook URLs that `SETUP.md` names from the environment, and refuses to run until every URL is set. `--apply` creates only free configuration. It writes the IDs to `telnyx-migration/telnyx.env` (readable only by you, and added to `.gitignore`) and a `telnyx-undo.sh` that deletes everything it created, newest first. If a step fails, it says what was already created and writes `telnyx-undo.sh` for that part. It won't run again while `telnyx.env` or `telnyx-undo.sh` is there, so a retry can't orphan what an earlier run created. Buying or porting numbers and registrations stay with a person.

### Dashboard configuration

Some flows live in the provider's dashboard, not in code: Twilio Studio flows, the webhooks set on each number, TwiML Apps and Messaging Services; Vapi assistants and tools; ElevenLabs agents. Export them with your own credentials (read from the environment, read-only, never written to disk), then scan again so the classify prompt lists the files:

```bash
TWILIO_ACCOUNT_SID=... TWILIO_AUTH_TOKEN=... npx @telnyx/migrate export --from twilio
npx @telnyx/migrate scan
```

Files go to `telnyx-migration/provider-config/<provider>/`, with credentials redacted: values under secret-looking keys (tokens, API keys, passwords), header pairs such as `{ "key": "Authorization", "value": ... }`, and credentials in URLs (`https://user:pass@host`, `?api_key=`). `export` and `usage` also write `telnyx-migration/.gitignore` so `provider-config/` and `usage.json` stay out of git. Nothing is sent to Telnyx.

### Terminal output

<img src="docs/cli.png" alt="telnyx-migrate scan and plan in a terminal" width="640">

In an interactive terminal the CLI shows a Telnyx-branded banner, progress while scanning, and summaries of providers, tasks and estimated savings with next steps. Output is plain text when piped, in CI, with `NO_COLOR` or `TERM=dumb`, or with `--no-color`; `FORCE_COLOR=1` turns colour on.

### What the scan reads

Source files (JavaScript/TypeScript, Python, Ruby, Java, Kotlin, Go, C#, PHP, Swift, Objective-C, Dart), dependency manifests (npm, PyPI, RubyGems, Maven and Gradle including version catalogs, Go modules, NuGet, Composer, CocoaPods, Swift Package Manager, pub), markup and config files (`.xml`, `.json`, `.yaml`), and environment templates such as `.env.example`. It reads only environment templates (`.example`, `.sample`, `.template`, `.dist`) and skips every other `.env*` file (`.env`, `.env.local`, `.env.production`, ...: they hold secrets), lockfiles, dependency folders (`node_modules`, `vendor`, virtual environments), build output, generated code (protobuf and gRPC stubs such as `*.pb.go` or `*_pb.d.ts`, Dart codegen, minified bundles, `generated`/`GeneratedFiles` folders, and files headed "Code generated ... DO NOT EDIT" or `@generated`), hidden folders and files over 1 MB.

## Development

```bash
cd migration
npm ci
npm test          # unit tests
npm run typecheck
npm run eval      # scan accuracy and knowledge coverage on the fixture apps
evals/corpus/fetch.sh && npm run eval:corpus   # the same on 32 pinned public repos
npm run build     # compile to dist/ (needed for the bin and evals/classify.sh)
npm run check     # everything CI runs: typecheck, tests, build, strict knowledge validation, eval gate
```

| Path | Contents |
| --- | --- |
| `src/` | CLI: `scan.ts`, `classify-prompt.ts`, `flows.ts` (flows.json validation), `plan.ts`, `pricing.ts`, `render/` (Markdown outputs), `report/` (HTML report and AI pass) |
| `templates/` | The report's HTML template and Telnyx-styled CSS |
| `knowledge/` | The knowledge base. Formats are in [`knowledge/README.md`](knowledge/README.md). |
| `evals/` | Fixture apps with expected answers, the scorer and the agent runner. See [`evals/README.md`](evals/README.md). |
| `tests/` | Unit tests with a small, fixed knowledge base in `tests/fixtures/`. |

The only runtime dependency is [`yaml`](https://www.npmjs.com/package/yaml).
