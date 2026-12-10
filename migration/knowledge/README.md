# Migration knowledge base

The knowledge base maps competitor products to provider-neutral **flow types**, and each flow type to a Telnyx implementation. The `telnyx-migrate` CLI reads it to detect providers (`scan`) and to assemble migration plans (`plan`).

```
knowledge/
  flows.yaml                         flow type definitions (the shared vocabulary)
  competitors/<competitor>/
    detection.yaml                   how to recognise the competitor in a codebase
    <product>.yaml                   construct-level mappings to flow types
    RESEARCH.md                      research notes, sources, open questions
  telnyx/<flow-id>.yaml              the Telnyx target for one flow type
```

Rules for every file:

- YAML, two-space indent, UTF-8. Every file must parse.
- Every `flow:` value must be an id from `flows.yaml`. Add new flow types there first.
- `verified_on` is the date (YYYY-MM-DD) someone last checked the file against the vendor's live docs.
- Every factual claim about a vendor API cites a docs URL in `docs` or `sources`. Do not invent parameters, defaults or limits. If you can't confirm something, put it under `open_questions` instead.
- Keep code examples short (under 15 lines) and runnable in spirit.
- Name parameters so the planner can match what a classifier records from code. Use `Verb@attribute` for markup attributes (`Gather@speechTimeout`), dotted paths for nested JSON fields (`customer.number`), and the plain name for API parameters (`statusCallback`). Separate alternative names with ` / `. Put explanations in `notes`, never in the name.
- Markup `content_patterns` must be specific to the vendor (an element or field name only that vendor uses). A pattern such as `.` is only acceptable when `file_patterns` restricts it to the vendor's own config files.

## `competitors/<competitor>/detection.yaml`

Detection data is deliberately mechanical. `scan` uses it to find *where* a provider is used, never *what* the code does.

```yaml
competitor: twilio                 # lowercase id, same as the folder name
display_name: Twilio
docs: https://www.twilio.com/docs
verified_on: 2026-12-07
packages:                          # dependency names, per ecosystem
  npm: [twilio]
  pypi: [twilio]
  rubygems: [twilio-ruby]
  maven: [com.twilio.sdk:twilio]   # groupId:artifactId
  go: [github.com/twilio/twilio-go]
  nuget: [Twilio]
  composer: [twilio/sdk]
  cocoapods: [TwilioVoice]         # pod names in a Podfile
  swiftpm: [github.com/twilio/twilio-voice-ios]  # repository URL, lowercase, no scheme or .git
  pub: [twilio_voice]              # pubspec.yaml dependency names
  # maven also covers Android: build.gradle(.kts) and gradle/libs.versions.toml
imports:                           # regexes (JavaScript syntax) matched per source line
  javascript: ["require\\(['\"]twilio['\"]\\)", "from ['\"]twilio['\"]"]
  python: ["^\\s*(from|import)\\s+twilio\\b"]
  ruby: ["require ['\"]twilio-ruby['\"]"]
  java: ["import com\\.twilio\\."]
  go: ["\"github\\.com/twilio/twilio-go"]
  csharp: ["using Twilio"]
  php: ["use Twilio\\\\"]
  kotlin: ["^\\s*import\\s+com\\.twilio\\.voice\\."]   # Kotlin files also use the java patterns
  swift: ["^\\s*import\\s+TwilioVoice\\b"]                 # Objective-C (objc) files also use the swift patterns
  objc: ["#import\\s+<TwilioVoice/"]
  dart: ["package:twilio_voice/"]
api_hosts: ["api\\.twilio\\.com"]  # regexes for raw HTTP usage without an SDK
env_vars: ["^TWILIO_"]             # regexes for environment variable names
markup:                            # provider XML or JSON markup languages
  - name: TwiML
    file_patterns: ["\\.xml$"]     # regexes on file path
    content_patterns: ["<Response>", "<Gather\\b", "<Dial\\b"]  # any match flags the file
webhook_headers: [X-Twilio-Signature]
mentions: ["(?<![A-Za-z0-9])twilio(?![A-Za-z0-9])"]  # optional, case-insensitive; default is the id as a word.
                                   # Weak evidence for wrappers and handlers that name the provider
                                   # without importing it; only kept when the provider has strong signals.
console_config:                    # configuration that lives in the vendor dashboard, not in code
  - name: Studio flows
    flow_hint: voice.inbound.ivr
    export: "How a customer exports it (API endpoint, CLI command or console path)."
    docs: https://www.twilio.com/docs/studio
```

## `competitors/<competitor>/<product>.yaml`

One file per competitor product (for example `programmable-voice.yaml`, `messaging.yaml`).

```yaml
competitor: twilio
product: programmable-voice
display_name: Programmable Voice
docs: https://www.twilio.com/docs/voice
verified_on: 2026-12-07
sources: [https://www.twilio.com/docs/voice/twiml/gather]
mappings:
  - flow: voice.inbound.ivr
    constructs:                    # how the competitor implements this flow
      - kind: markup               # markup | sdk | rest | webhook | config
        name: "<Gather>"
        docs: https://www.twilio.com/docs/voice/twiml/gather
        example:
          language: python
          code: |
            response = VoiceResponse()
            gather = Gather(input="speech dtmf", action="/menu", speech_timeout="auto")
            gather.say("Press 1 for sales")
            response.append(gather)
    parameters:                    # parameter-level mapping, the most valuable part
      - competitor: speechTimeout
        telnyx: speechTimeout      # name on the Telnyx side, or null when there is none
        notes: "Twilio accepts 'auto'; check whether Telnyx does."
        difference: null           # a behaviour difference the agent must preserve, or null
    gaps:                          # competitor features Telnyx can't match directly
      - feature: "Enhanced speech model 'phone_call'"
        severity: workaround       # blocker | workaround | cosmetic
        workaround: "..."
        evidence: ["model=phone_call"]  # optional: parameters (with values) that prove the gap applies
unmapped:                          # competitor features with no flow type yet
  - name: "..."
    description: "..."
    suggested_flow: "voice.something"
open_questions:
  - "..."
```

## `telnyx/<flow-id>.yaml`

```yaml
flow: voice.inbound.ivr
verified_on: 2026-12-07
recommended:
  product: TeXML
  why: "Closest model to markup-based IVRs; most competitor verbs have a direct equivalent."
alternatives:
  - product: Call Control
    when: "The app needs event-driven control or fine-grained call state."
docs:
  - https://developers.telnyx.com/docs/voice/programmable-voice/texml-verbs/gather
skills: [telnyx-texml-python]      # skill folder names under ai/skills
examples:                          # paths in team-telnyx/telnyx-code-examples
  - path: python/voice/ivr
    description: "..."
setup_steps:                       # non-code steps (portal or API) needed before the code works
  - "Create a TeXML application and set its voice URL."
snippets:                          # minimal Telnyx implementation per language
  python: |
    ...
  javascript: |
    ...
  # also: go, java, ruby, php, csharp (server SDKs); swift, kotlin, dart for client SDKs.
  # Kotlin repos fall back to the java snippet and Objective-C repos to swift.
gotchas:
  - "TeXML <Record> defaults to dual-channel."
open_questions: []
```

## Maintenance

Vendors change their docs and prices. `npm run check:links` checks every documentation URL the knowledge base cites (API endpoints quoted as examples are skipped) and lists the ones that no longer resolve; a moved page usually means the mapping next to it needs a fresh look. Some vendor sites block automated requests, so a page their own navigation still links to may show up as a false positive (Plivo's Conference XML page did on 2026-12-08). Re-check prices against each vendor's pricing page and update `verified_on` when you do.
