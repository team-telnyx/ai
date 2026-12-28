/**
 * Structural validation for operational guides.
 * No API key needed — validates file structure, content, and parity with agent.json.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = typeof import.meta.dirname === "string"
  ? import.meta.dirname
  : dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const GUIDES_DIR = join(ROOT, "guides");
const SKILLS_DIR = join(ROOT, "skills");
// agent.json lives alongside guides in the repo root (site is a separate repo)
const AGENT_JSON_PATH = join(ROOT, "agent.json");

// Load agent.json
const agentJson = JSON.parse(readFileSync(AGENT_JSON_PATH, "utf-8"));

// Get guide files
const guideFiles = readdirSync(GUIDES_DIR).filter((f) => f.endsWith(".md"));

// Get capabilities with guide fields
const capabilitiesWithGuides = agentJson.capabilities.filter(
  (c: any) => c.guide
);
const guidePathsFromAgent = capabilitiesWithGuides.map((c: any) =>
  c.guide.replace(/^\/guides\//, "")
);

describe("agent.json validity", () => {
  it("is valid JSON with required top-level keys", () => {
    for (const key of ["name", "capabilities", "auth", "cli", "sdks"]) {
      assert.ok(
        key in agentJson,
        `agent.json missing required key: ${key}`
      );
    }
  });

  it("lists exactly the telnyx-agent commands in cli/src/index.ts COMMANDS", () => {
    // cli.commands is hand-maintained; keep it equal to the dispatch table so
    // agents are never told about commands that print "Unknown command".
    const indexSrc = readFileSync(join(ROOT, "cli", "src", "index.ts"), "utf-8");
    const start = indexSrc.indexOf("const COMMANDS: Record<string,");
    assert.ok(start >= 0, "cli/src/index.ts: COMMANDS map not found");
    const open = indexSrc.indexOf("= {", start);
    const body = indexSrc.slice(open, indexSrc.indexOf("\n};", open));
    const dispatchKeys = [...body.matchAll(/^\s{2}"?([a-z0-9-]+)"?:/gm)].map((m) => m[1]).sort();
    assert.ok(dispatchKeys.length > 50, "COMMANDS map parsed too few keys");

    const manifestCommands = [...agentJson.cli.commands].sort();
    assert.deepEqual(
      manifestCommands,
      dispatchKeys,
      "agent.json cli.commands must match the COMMANDS keys in cli/src/index.ts"
    );
    assert.equal(agentJson.cli.package, "@telnyx/agent-cli");
    assert.equal(agentJson.cli.binary, "telnyx-agent");
  });

  it("keeps canonical RCS discovery synchronized", () => {
    const rcs = agentJson.capabilities.find((capability: any) => capability.id === "rcs");
    assert.ok(rcs, "agent.json missing RCS capability");
    assert.equal(rcs.guide, "/guides/rcs-messaging.md");
    assert.equal(rcs.api, "POST /v2/messages/rcs");
    assert.match(rcs.cli, /telnyx-agent rcs-send/);

    const guide = readFileSync(join(GUIDES_DIR, "rcs-messaging.md"), "utf-8");
    assert.match(guide, /POST \/v2\/messages\/rcs/);
    assert.match(guide, /GET \/v2\/messaging\/rcs\/capabilities\/\{agent_id\}\/\{phone_number\}/);
    assert.match(guide, /telnyx-agent rcs-send/);
    assert.match(guide, /telnyx-agent rcs-capabilities/);
    assert.match(guide, /skills\/telnyx-messaging-hosted-curl\/SKILL\.md/);
  });
});

describe("Meeting Bot plugin catalogs", () => {
  const rootReadme = readFileSync(join(ROOT, "README.md"), "utf-8");
  const pluginsReadme = readFileSync(join(ROOT, "plugins", "README.md"), "utf-8");
  const skillsReadme = readFileSync(join(SKILLS_DIR, "README.md"), "utf-8");
  const rootPlugin = JSON.parse(readFileSync(join(ROOT, "plugin.json"), "utf-8"));
  const marketplace = JSON.parse(
    readFileSync(join(ROOT, ".claude-plugin", "marketplace.json"), "utf-8")
  );
  const aiPluginDir = join(ROOT, "providers", "claude", "plugins", "telnyx-ai");
  const aiManifest = JSON.parse(
    readFileSync(join(aiPluginDir, ".claude-plugin", "plugin.json"), "utf-8")
  );
  const aiSkillCount = readdirSync(join(aiPluginDir, "skills"), {
    withFileTypes: true,
  }).filter((entry: { isDirectory(): boolean }) => entry.isDirectory()).length;
  const catalogRow = pluginsReadme
    .split("\n")
    .find((line: string) => line.startsWith("| `telnyx-ai` |"));
  const aiMarketplace = marketplace.plugins.find(
    (plugin: any) => plugin.name === "telnyx-ai"
  );

  it("advertises Meeting Bot with the actual telnyx-ai skill count", () => {
    assert.equal(aiSkillCount, 13);
    assert.ok(catalogRow, "plugins/README.md missing telnyx-ai row");
    assert.match(catalogRow, /Meeting Bot/);
    assert.ok(catalogRow.endsWith(`| ${aiSkillCount} |`));
    assert.match(rootReadme, /telnyx-ai@telnyx[^\n]*Meeting Bot/);
    assert.match(rootPlugin.description, /Meeting Bot/);
    assert.match(skillsReadme, /`telnyx-meeting-bot`[^\n]*Zoom[^\n]*Webex/);
    assert.match(skillsReadme, /telnyx-ai@telnyx[^\n]*Meeting Bot/);
    assert.ok(aiMarketplace, "marketplace missing telnyx-ai plugin");
    assert.match(aiMarketplace.description, /Meeting Bot/);
    assert.equal(aiManifest.description, aiMarketplace.description);
    assert.ok(aiManifest.keywords.includes("meeting-bot"));
  });
});

describe("Meeting Bot discovery and durable alert contract", () => {
  const capability = agentJson.capabilities.find(
    (candidate: any) => candidate.id === "meeting_bot"
  );
  const guide = readFileSync(join(GUIDES_DIR, "meeting-bot.md"), "utf-8");
  const skill = readFileSync(
    join(SKILLS_DIR, "telnyx-meeting-bot", "SKILL.md"),
    "utf-8"
  );
  const publicMeetingBotArtifacts = new Map([
    ["guide", guide],
    ["canonical skill", skill],
    [
      "Claude skill",
      readFileSync(
        join(ROOT, "providers", "claude", "plugins", "telnyx-ai", "skills", "telnyx-meeting-bot", "SKILL.md"),
        "utf-8"
      ),
    ],
    [
      "Cursor skill",
      readFileSync(
        join(ROOT, "providers", "cursor", "plugin", "skills", "telnyx-meeting-bot", "SKILL.md"),
        "utf-8"
      ),
    ],
  ]);
  const repeatProtocol = readFileSync(
    join(SKILLS_DIR, "telnyx-meeting-bot", "references", "repeating-semantic-actions.md"),
    "utf-8"
  );
  const artifactRecovery = readFileSync(
    join(SKILLS_DIR, "telnyx-meeting-bot", "references", "artifact-selection-and-recovery.md"),
    "utf-8"
  );

  it("keeps public Meeting Bot artifacts free of internal provider names", () => {
    const forbiddenProviderHash = "2ed6b4c1ae9f8249477df9193d20e75474c152748e0f2a2cc224ead2e1c8769d";
    for (const [name, content] of publicMeetingBotArtifacts) {
      const wordHashes = (content.toLowerCase().match(/[a-z]+/g) ?? []).map((word) =>
        createHash("sha256").update(word).digest("hex")
      );
      assert.ok(
        !wordHashes.includes(forbiddenProviderHash),
        `${name} contains a forbidden internal provider name`
      );
    }
  });

  it("registers the canonical capability and guide", () => {
    assert.ok(capability, 'agent.json missing the "meeting_bot" capability');
    assert.equal(capability.guide, "/guides/meeting-bot.md");
    assert.equal(capability.api, "POST /v2/meeting_sessions");
    assert.equal(capability.docs, "https://developers.telnyx.com/docs/meeting");
    assert.match(guide, /https:\/\/api\.telnyx\.com\/v2\/meeting_bot\/mcp/);
    assert.match(guide, /skills\/telnyx-meeting-bot\/SKILL\.md/);
    assert.match(guide, /https:\/\/developers\.telnyx\.com\/docs\/meeting/);
    assert.doesNotMatch(guide, /meeting-bot-service/);
    assert.doesNotMatch(skill, /meeting-bot-service/);
    assert.match(guide, /wait_seconds=2/);
    assert.match(guide, /actions\/speak/);
    assert.match(
      guide,
      /headers\.set\("Authorization", \["Bearer", apiKey\]\.join\(" "\)\);/
    );
    for (const type of ["summary", "action_items", "decisions", "topics", "open_questions", "custom"]) {
      assert.ok(
        guide.includes("| `" + type + "` |"),
        `meeting-bot guide missing artifact type: ${type}`
      );
    }
  });

  it("keeps mention delivery crash-safe", () => {
    assert.match(skill, /"status": "pending"/);
    assert.match(skill, /stable `delivery_id`/);
    assert.match(skill, /Mark the outbox item\s+`sent` only after confirmed delivery/);
    assert.match(skill, /retry pending alerts/i);
    assert.match(skill, /wait_seconds: 2/);
    assert.match(skill, /## Worked Interpretations/);
    assert.match(skill, /### Mention alert and final summary/);
    assert.match(skill, /### Reactive lunch answer/);
    assert.match(skill, /### Demo: delegated attendance and TL;DR/);
    assert.match(skill, /Anusha cannot attend → texts her agent → colleagues see her bot join/);
    assert.match(skill, /A one-shot\s+key uses only session and rule/);
    assert.match(skill, /"key": "action:<session_id>:<rule_id>"/);
    assert.doesNotMatch(skill, /"key": "action:<session_id>:<rule_id>:<first_trigger_seq>"/);
    assert.match(skill, /repeating-semantic-actions\.md/);
    assert.match(skill, /persist `occurrence_first_seq` and `evidence_seqs`/);
    assert.match(skill, /action:<session_id>:<rule_id>:repeat:<occurrence_first_seq>/);
    assert.match(skill, /repeating literal rule, atomically claim `action:<session_id>:<rule_id>:repeat:<segment\.seq>`/);
    assert.match(skill, /never key from the newest evaluation segment/);
    assert.match(repeatProtocol, /shortest contiguous suffix ending at the current sequence/);
    assert.match(repeatProtocol, /durable exclusive lease/);
    assert.match(repeatProtocol, /active_occurrence/);
    assert.match(repeatProtocol, /compares the prior `generation`, lease owner\/validity, and prior\s+`last_evaluated_seq`/);
    assert.match(repeatProtocol, /must fail that CAS/);
    assert.match(repeatProtocol, /one per-sequence CAS transaction/);
    assert.match(repeatProtocol, /That same transaction must advance `last_evaluated_seq`/);
    assert.match(repeatProtocol, /create `active_occurrence` plus the durable\s+`claimed` action/);
    assert.match(repeatProtocol, /second CAS changes that\s+claim from `claimed` to `dispatching`/);
    assert.match(repeatProtocol, /CAS loser reloads state without dispatching/);
    assert.match(repeatProtocol, /never advance the cursor and clear in separate\s+writes/);
    assert.match(repeatProtocol, /every positive overlapping window reuses its\s+persisted claim key/);
    assert.match(repeatProtocol, /context window contains none of the persisted `evidence_seqs`/);
    assert.match(repeatProtocol, /persisted semantic condition evaluates false/);
    assert.match(repeatProtocol, /clear commits and a\s+still-later ordered evaluation produces a new false-to-true transition/);
    assert.match(skill, /do \*\*not\*\* automatically repeat an\s+accepted action/);
    assert.match(skill, /Creating the claim only reserves its key/);
    assert.match(skill, /a CAS changes `claimed`\s+\(or proven `pre_send_failed`\) to `dispatching` immediately before the transport\s+call/);
    assert.match(skill, /no request\s+bytes were sent may mark `pre_send_failed`/);
    assert.match(skill, /Before\s+evaluating triggers, atomically convert every recovered\s+live-action claim still marked `dispatching` to `outcome_unknown`/);
    assert.match(skill, /never redispatch it/);
    assert.match(guide, /successful `claimed` → `dispatching` CAS immediately before transport/);
    assert.match(guide, /convert any recovered\s+`dispatching` speech\/chat claim to `outcome_unknown` before evaluating triggers/);
  });

  it("selects the final summary and retries only proven non-dispatches", () => {
    assert.match(skill, /artifact-selection-and-recovery\.md/);
    assert.match(skill, /`transcript\.completed\.occurred_at`/);
    assert.doesNotMatch(skill, /summary_creation_attempted/);
    assert.match(guide, /no automatic-origin marker/);
    assert.match(guide, /`pre_send_failed`/);
    assert.match(guide, /`outcome_unknown`/);
    assert.match(artifactRecovery, /no `automatic`, `origin`, or final-summary marker/);
    assert.match(artifactRecovery, /known_manual_artifact_ids/);
    assert.match(artifactRecovery, /unreconciled_unknown_manual_creates/);
    assert.match(artifactRecovery, /`created_at >= transcript_completed_at`/);
    assert.match(artifactRecovery, /Poll all current candidates/);
    assert.match(artifactRecovery, /Never use\s+artifact ID, list order, completion order, or client-clock windows as an\s+origin tie-breaker/);
    assert.match(artifactRecovery, /two\s+candidates share the minimum timestamp/);
    assert.match(artifactRecovery, /Rank\s+\*\*all statuses\*\* before filtering by status/);
    assert.match(artifactRecovery, /never skip to a later completed candidate/);
    assert.match(artifactRecovery, /unique closest is\s+`failed`.*use the fallback rather than a later\s+artifact/s);
    assert.match(artifactRecovery, /same-type unknown create remains unreconciled/);
    assert.match(artifactRecovery, /every otherwise-unrecognized\s+same-type artifact is possible manual output/);
    assert.match(artifactRecovery, /Immediately before fallback, re-list once more/);
    assert.match(artifactRecovery, /proves that no request bytes were sent/);
    assert.match(artifactRecovery, /Recovery from either `dispatching` or `outcome_unknown`\s+must persist an unreconciled same-type unknown-create marker and\s+re-list\/reconcile only/);
    assert.match(artifactRecovery, /Never collapse `pre_send_failed` and `outcome_unknown`/);
  });

  it("documents REST-only assistant and Anam avatar contracts", () => {
    const jsonAfter = (heading: string) => {
      const start = guide.indexOf(heading);
      assert.notEqual(start, -1, `guide missing ${heading}`);
      const match = /```json\n([\s\S]*?)\n```/.exec(guide.slice(start));
      assert.ok(match, `${heading} needs a JSON body`);
      return JSON.parse(match[1]!);
    };

    const assistant = jsonAfter("### Portal Assistant REST create");
    assert.deepEqual(Object.keys(assistant).sort(), ["assistant", "idempotency_key", "meeting_url"]);
    assert.deepEqual(Object.keys(assistant.assistant).sort(), [
      "audio_gate",
      "dynamic_variables",
      "id",
      "leave_on_end",
    ]);
    assert.match(skill, /## Portal-configured Assistant \(REST-only\)/);
    assert.match(skill, /higher meeting-media usage and cost/);
    assert.match(guide, /higher meeting-media usage and cost/);
    assert.match(skill, /meeting media layer creates the Output Media page/);
    assert.match(guide, /meeting media layer creates the Output Media page/);
    assert.match(skill, /choose its transport[\s\S]*Ordinary sessions use MCP `join_meeting`[\s\S]*Portal Assistant or Anam avatar session uses REST/i);
    assert.match(skill, /"create_transport": "mcp-or-rest"/);
    assert.match(skill, /"create_request_without_write_only_secrets": \{\}/);
    assert.match(skill, /"avatar_api_key_secret_ref": null/);
    assert.match(skill, /retry the original create through its recorded[\s\S]*transport[\s\S]*never substitute MCP for a REST-only create/i);
    assert.match(skill, /REST is a fallback transport for ordinary sessions when MCP is unavailable[\s\S]*required for Portal Assistant and Anam avatar creates/i);
    assert.doesNotMatch(skill, /\]\(\.\.\/\.\.\/guides\/meeting-bot\.md\)/);
    assert.match(skill, /https:\/\/github\.com\/team-telnyx\/ai\/blob\/main\/guides\/meeting-bot\.md/);
    assert.match(guide, /REST-only[\s\S]*absent from MCP `join_meeting`/);
    assert.match(guide, /immediate-only[\s\S]*`join_at`[\s\S]*`barge_in`/);
    assert.match(guide, /63 customer entries[\s\S]*1–128[\s\S]*2048[\s\S]*reserved/i);
    assert.match(guide, /`starting`, `connected`, `failed`, `ended`/);
    assert.match(guide, /`joined_at` is attendance evidence/);
    assert.match(guide, /normal Telnyx API key as a bearer\s+token/);
    assert.doesNotMatch(guide, /Gateway Rev2/);
    assert.doesNotMatch(guide, /@assistant-session\.json/);
    const assistantSection = guide.slice(guide.indexOf("### Portal Assistant REST create"));
    const assistantBash = /```bash\n([\s\S]*?)\n```/.exec(assistantSection)?.[1];
    assert.ok(assistantBash, "Portal Assistant section needs a Bash request");
    const assistantSyntax = spawnSync("bash", ["-n"], { input: assistantBash, encoding: "utf8" });
    assert.equal(assistantSyntax.status, 0, assistantSyntax.stderr);
    assert.match(assistantBash, /--data-binary[\s\S]*"assistant"/);
    assert.match(assistantBash, /Authorization: Bearer \$TELNYX_API_KEY/);
    assert.doesNotMatch(JSON.stringify(assistant), /join_at|barge_in/);

    const avatar = jsonAfter("### Anam avatar REST create");
    assert.deepEqual(Object.keys(avatar).sort(), ["avatar", "idempotency_key", "meeting_url"]);
    assert.deepEqual(Object.keys(avatar.avatar).sort(), ["api_key", "avatar_id", "provider"]);
    assert.match(skill, /## Anam Avatar \(REST-only\)/);
    assert.match(guide, /write-only[\s\S]*must not be persisted, logged, or reported/i);
    assert.doesNotMatch(guide, /@anam-avatar-session\.json/);
    assert.match(guide, /jq -n[\s\S]*api_key: env\.ANAM_API_KEY[\s\S]*\| curl/);
    assert.match(guide, /--data-binary @-/);
    assert.doesNotMatch(guide, /\$\{ANAM_API_KEY\}|--arg api_key/);
    assert.match(guide, /ANAM_API_KEY[\s\S]*already exported from[\s\S]*a backend secret store/i);
    const avatarSection = guide.slice(guide.indexOf("### Anam avatar REST create"));
    assert.doesNotMatch(avatarSection, /Supported Output Media platforms/);
    const avatarBash = /```bash\n([\s\S]*?)\n```/.exec(avatarSection)?.[1];
    assert.ok(avatarBash, "Anam avatar section needs a Bash request");
    const syntax = spawnSync("bash", ["-n"], { input: avatarBash, encoding: "utf8" });
    assert.equal(syntax.status, 0, syntax.stderr);
    assert.match(avatarBash, /Authorization: Bearer \$TELNYX_API_KEY/);
    assert.match(skill, /Send the standard bearer-token `Authorization` header\. REST responses use/);
    assert.match(guide, /`starting`, `connected`, `degraded`, `disconnected`/);
    assert.match(guide, /camera_image/);
    assert.match(guide, /speak_on_enter[\s\S]*active[\s\S]*avatar[\s\S]*connected/i);
    assert.match(guide, /no\s+(?:supported\s+)?prewarm[\s\S]*Output Media page/i);
    assert.doesNotMatch(JSON.stringify(avatar), /join_at/);

    const combined = jsonAfter("### Combined REST create");
    assert.deepEqual(Object.keys(combined).sort(), ["assistant", "avatar", "idempotency_key", "meeting_url"]);
    assert.match(guide, /Assistant provides the\s+conversation and voice;\s+the avatar lip-syncs its speech/i);
    assert.match(guide, /both readiness axes[\s\S]*`joined_at`/i);
    assert.doesNotMatch(JSON.stringify(combined), /join_at|barge_in/);
  });
});

describe("guide ↔ agent.json parity", () => {
  it("every capability with a guide field → file exists", () => {
    for (const cap of capabilitiesWithGuides) {
      const filename = cap.guide.replace(/^\/guides\//, "");
      const filepath = join(GUIDES_DIR, filename);
      assert.ok(
        existsSync(filepath),
        `Capability "${cap.id}" references guide "${cap.guide}" but file not found at ${filepath}`
      );
    }
  });

  it("every .md file in guides/ is referenced by at least one capability", () => {
    for (const file of guideFiles) {
      assert.ok(
        guidePathsFromAgent.includes(file),
        `Guide file "${file}" is not referenced by any capability in agent.json`
      );
    }
  });

  it("total guide count matches guide fields count in agent.json", () => {
    assert.equal(
      guideFiles.length,
      guidePathsFromAgent.length,
      `Guide files (${guideFiles.length}) != agent.json guide refs (${guidePathsFromAgent.length})`
    );
  });
});

describe("Verify discovery parity", () => {
  const verifyCapability = agentJson.capabilities.find((c: any) => c.id === "verify");
  const verifyGuide = readFileSync(join(GUIDES_DIR, "phone-verification.md"), "utf-8");

  it("advertises WhatsApp with the current endpoint and generated CLI command", () => {
    assert.ok(verifyCapability, 'agent.json missing the "verify" capability');
    assert.match(verifyCapability.description, /SMS.*voice call.*flash call.*WhatsApp/i);
    assert.equal(verifyCapability.api, "POST /v2/verifications/whatsapp");
    assert.equal(
      verifyCapability.cli,
      "telnyx-agent verify-send --phone-number +15551234567 --verify-profile-id prof_xxx --method whatsapp"
    );

    assert.match(verifyGuide, /SMS.*voice call.*flash call.*WhatsApp/i);
    assert.match(verifyGuide, /### Send WhatsApp Verification/);
    assert.match(verifyGuide, /POST \/v2\/verifications\/whatsapp/);
    assert.ok(
      verifyGuide.includes(verifyCapability.cli),
      "phone verification guide must include the canonical Verify CLI example"
    );
  });
});

describe("Edge Compute guide regression", () => {
  const guide = readFileSync(join(GUIDES_DIR, "edge-compute.md"), "utf-8");

  it("distinguishes released runtime logs from ship-failure logs", () => {
    assert.match(guide, /^### Runtime logs$/m);
    assert.match(guide, /ship-failure logs, not deployed-function runtime output/);
    assert.match(guide, /telnyx-edge logs my-function --since 10m --last 200/);
    assert.match(guide, /telnyx-edge logs my-function --json/);
    assert.match(guide, /historical window; lines can arrive a few seconds/);
  });

  it("documents released SQL export and standard-input import safety boundaries", () => {
    assert.match(guide, /^### SQL export and standard-input import$/m);
    assert.match(guide, /storage sqldb export "\$SQLDB_ID" --remote --output \.\/database\.sql/);
    assert.match(guide, /storage sqldb export "\$SOURCE_SQLDB_ID" --remote --output -/);
    assert.match(guide, /storage sqldb execute "\$DEST_SQLDB_ID" --remote --file -/);
    assert.match(guide, /not a point-in-time snapshot, refuses virtual tables, and may contain sensitive data/);
    assert.match(guide, /do not combine `--no-data` with `--no-schema`/);
    assert.match(guide, /can partially modify the destination on failure, and is not a transactional restore/);
    assert.match(guide, /empty\/disposable destination/);
    assert.match(guide, /never pipe blindly into a populated production database/);
  });

  it("documents released metrics, deployment history, and invocation logs", () => {
    assert.match(guide, /^### Observability and deployment history$/m);
    assert.match(guide, /telnyx-edge metrics my-function --since 24h/);
    assert.match(guide, /telnyx-edge metrics my-function --errors --json/);
    assert.match(guide, /telnyx-edge logs my-function --type invocations --since 10m --last 200/);
    assert.match(guide, /telnyx-edge deployments my-function --json/);
    assert.match(guide, /build failure has no revision and cannot be a rollback target/);
  });

  it("documents the released v0.8.0 private networking, tunnel, restore, and update surfaces", () => {
    assert.match(guide, /### CPU sandboxes and private ingress$/m);
    assert.match(guide, /sandbox-cpu create .*--private-network <network-uuid>/);
    assert.match(guide, /sandbox-cpu batch .*--private-network <network-uuid>/);
    assert.match(guide, /sandbox-cpu fork job --private-network none/);
    assert.match(guide, /sandbox-cpu network set job --egress allowlist --allow-out api\.example\.com --private-network <network-uuid>/);
    assert.match(guide, /network set.*replaces the entire egress policy.*--allow-out/s);
    assert.match(guide, /automatic for TCP, UDP, and ICMP/);
    assert.match(guide, /macOS reports an ICMP socket privilege error/);
    assert.match(guide, /sudo env TELNYX_TUNNEL_TOKEN=.*telnyx-edge tunnel run/);
    assert.match(guide, /network route add my-network 10\.20\.0\.0\/16 --tunnel local-dc/);
    assert.match(guide, /network interface create my-network --region <cloud-vpn-region> --wait/);
    assert.match(guide, /network peer create <interface> laptop --config \.\/laptop\.conf/);
    assert.match(guide, /network router create my-network --region <tailscale-region> --route 172\.27\.0\.0\/24 --auth-key-file \.\/tailscale\.key --wait/);
    assert.match(guide, /### Large SQL restore and CLI update$/m);
    assert.match(guide, /storage sqldb import "\$SQLDB_ID" --file \.\/database\.sql --yes/);
    assert.match(guide, /storage sqldb import "\$SQLDB_ID" --from-export <export-id> --yes/);
    assert.match(guide, /up to 100 MiB/);
    assert.match(guide, /telnyx-edge update --yes/);
  });

  it("documents the released v0.8.1 CPU auto-resume, immutable SQL region, and DNS forward-zone workflows", () => {
    assert.match(guide, /sandbox-cpu create --image docker\.io\/library\/python:3\.13-slim.*--auto-resume/s);
    assert.match(guide, /Pass `--auto-resume` to `create`, `batch`, or `update`/);
    assert.match(guide, /sandbox-cpu update <ref> --auto-resume=false/);
    assert.match(guide, /storage sqldb create --name my-app-db --region eu-west-1/);
    assert.match(guide, /region at creation if required; it is immutable/);
    assert.match(guide, /network dns create my-network --region <interface-region> --forward-zone corp\.example\.com=10\.60\.0\.53 --wait/);
    assert.match(guide, /network dns forward-zone add <dns-name-or-id> lan\.example\.com=10\.61\.0\.53 --wait/);
    assert.match(guide, /network dns forward-zone remove <dns-name-or-id> lan\.example\.com --wait/);
    assert.match(guide, /one to three reachable private IPv4 DNS servers; public names still resolve normally/);
  });

  it("documents Stateful Actor regional home pinning and its non-migration constraint", () => {
    assert.match(guide, /home = "ap-southeast-2"/);
    assert.match(guide, /in its `\[\[actors\]\]` block/);
    assert.match(guide, /Set it before the type's first `ship`/);
    assert.match(guide, /actor state is not migrated/);
    assert.match(guide, /deleting it and shipping it again with empty state/);
  });

  it("documents the released v0.7.3 CPU and GPU sandbox surfaces", () => {
    assert.match(guide, /### CPU and GPU sandboxes$/m);
    assert.match(guide, /sandbox-cpu create --image docker\.io\/library\/python:3\.13-slim.*--region us-east-2/s);
    assert.match(guide, /sandbox-cpu (?:list|get job|pause job|resume job|terminate job --yes)/);
    assert.match(guide, /sandbox-cpu logs job --follow/);
    assert.match(guide, /sandbox-cpu metrics job/);
    assert.match(guide, /sandbox-cpu template logs py --source build --region us-east-2/);
    assert.match(guide, /sandbox-cpu template logs py --source start --region us-east-2/);
    assert.match(guide, /sandbox-cpu template logs py --follow --region us-east-2/);
    assert.match(guide, /sandbox-gpu create --image vllm\/vllm-openai:v0\.19\.0 --gpu B300:8 --idempotency-key <key> --wait/);
    assert.match(guide, /sandboxes_not_whitelisted/);
    assert.match(guide, /enabled per account/);
  });
});

describe("AI assistant guide contract regression", () => {
  const guide = readFileSync(join(GUIDES_DIR, "ai-assistants.md"), "utf-8");
  const capability = agentJson.capabilities.find((c: any) => c.id === "ai_assistants");

  it("keeps assistant creation independent of PSTN provisioning", () => {
    assert.deepEqual(capability.requires, []);
    assert.match(capability.cli, /^telnyx-agent create-ai-assistant /);
    assert.match(guide, /phone number only when using PSTN/);
    assert.match(guide, /## Test Without a Phone Number/);
  });

  it("documents POST examples without incorrectly excluding supported PATCH updates", () => {
    const section = guide.split("### Update Assistant")[1]?.split("### Delete Assistant")[0];
    assert.ok(section);
    assert.match(section, /\*\*`POST \/v2\/ai\/assistants\/\{id\}`\*\*/);
    assert.match(section, /Both `POST` and `PATCH` are supported/);
    assert.doesNotMatch(section, /PATCH[^\n]*(unsupported|invalid|does not work)/i);
  });

  it("keeps stale model, inline voice and nonexistent toolkit examples out", () => {
    assert.doesNotMatch(guide, /meta-llama\/Llama-3\.3|en-US-Neural2|telnyx\s+ai\s+models/);
    assert.doesNotMatch(guide, /from telnyx_agent_toolkit import TelnyxToolkit|knowledge_base_ids|ai\/knowledge_bases/);
    assert.match(guide, /payload\.get\("data", payload\)/);
    assert.match(guide, /payload\.data \?\? payload/);
    assert.match(guide, /metadata->assistant_id=eq\.\$ASSISTANT_ID/);
  });

  it("keeps executable Python examples syntactically valid without making API calls", () => {
    const blocks = [...guide.matchAll(/```python\n([\s\S]*?)\n```/g)];
    assert.ok(blocks.length > 0);
    for (const [, code] of blocks) {
      const parsed = spawnSync("python3", ["-c", "import ast,sys; ast.parse(sys.stdin.read())"], {
        input: code, encoding: "utf8", timeout: 10000,
      });
      assert.equal(parsed.status, 0, parsed.stderr);
    }
  });

  it("runs the documented wiring only when synthetic resource/routing guards pass", () => {
    const section = guide.split("## Wiring to a Phone Number")[1];
    const code = /```bash\n([\s\S]*?)\n```/.exec(section ?? "")?.[1];
    assert.ok(code);
    assert.match(code, /\/texml/);
    assert.match(guide, /not atomic with concurrent number updates/);
    const fixture = `
      curl() {
        case " $* " in
          *" -X PATCH "*)
            printf 'FIXTURE_PATCH_ATTEMPT\\n' >&2
            if [ "$SCENARIO" = patch_failure ]; then return 22; fi
            if [ "$SCENARIO" = wrong_result ]; then
              printf '%s' '{"data":{"id":"YOUR_PHONE_NUMBER_RESOURCE_ID","connection_id":"wrong-app"}}'
            else
              printf '%s' '{"data":{"id":"YOUR_PHONE_NUMBER_RESOURCE_ID","connection_id":"fixture-app"}}'
            fi ;;
          *"/ai/assistants/YOUR_ASSISTANT_ID "*)
            if [ "$SCENARIO" = missing_app ]; then printf '%s' '{}'; else
              printf '%s' '{"data":{"telephony_settings":{"default_texml_app_id":"fixture-app"}}}'
            fi ;;
          *"/texml_applications/fixture-app "*)
            case "$SCENARIO" in
              inactive) printf '%s' '{"data":{"id":"fixture-app","active":false,"voice_url":"https://api.telnyx.com/v2/ai/assistants/YOUR_ASSISTANT_ID/texml","voice_method":"GET"}}' ;;
              wrong_route) printf '%s' '{"data":{"id":"fixture-app","active":true,"voice_url":"https://example.invalid/elsewhere","voice_method":"GET"}}' ;;
              wrong_method) printf '%s' '{"data":{"id":"fixture-app","active":true,"voice_url":"https://api.telnyx.com/v2/ai/assistants/YOUR_ASSISTANT_ID/texml","voice_method":"POST"}}' ;;
              *) printf '%s' '{"data":{"id":"fixture-app","active":true,"voice_url":"https://api.telnyx.com/v2/ai/assistants/YOUR_ASSISTANT_ID/texml","voice_method":"GET"}}' ;;
            esac ;;
          *"/phone_numbers/YOUR_PHONE_NUMBER_RESOURCE_ID "*)
            case "$SCENARIO" in
              assigned_elsewhere) printf '%s' '{"data":{"id":"YOUR_PHONE_NUMBER_RESOURCE_ID","connection_id":"other-app"}}' ;;
              already_assigned) printf '%s' '{"data":{"id":"YOUR_PHONE_NUMBER_RESOURCE_ID","connection_id":"fixture-app"}}' ;;
              *) printf '%s' '{"data":{"id":"YOUR_PHONE_NUMBER_RESOURCE_ID","connection_id":null}}' ;;
            esac ;;
          *) printf 'UNEXPECTED_FIXTURE_REQUEST\\n' >&2; return 99 ;;
        esac
      }
    `;
    for (const scenario of ["unassigned", "already_assigned", "missing_app", "inactive", "wrong_route", "wrong_method", "assigned_elsewhere", "patch_failure", "wrong_result"]) {
      const result = spawnSync("bash", ["-c", fixture + "\n" + code], {
        env: { PATH: process.env.PATH!, SCENARIO: scenario, TELNYX_API_KEY: "fixture-not-a-credential" },
        encoding: "utf8", timeout: 10000,
      });
      assert.equal(result.error, undefined, `${scenario}: ${result.error}`);
      assert.doesNotMatch(result.stderr, /UNEXPECTED_FIXTURE_REQUEST/, scenario);
      const patchCount = result.stderr.split("FIXTURE_PATCH_ATTEMPT").length - 1;
      if (["unassigned", "already_assigned"].includes(scenario)) {
        assert.equal(result.status, 0, `${scenario}: ${result.stderr}`);
        assert.equal(patchCount, 1, scenario);
      } else {
        assert.notEqual(result.status, 0, scenario);
        assert.equal(patchCount, ["patch_failure", "wrong_result"].includes(scenario) ? 1 : 0, scenario);
      }
    }
  });
});

describe("guide content requirements", () => {
  for (const file of guideFiles) {
    const filepath = join(GUIDES_DIR, file);
    const content = readFileSync(filepath, "utf-8");
    const lines = content.split("\n");

    describe(file, () => {
      it('has "## Prerequisites" section', () => {
        assert.ok(
          content.includes("## Prerequisites"),
          `${file} missing "## Prerequisites" section`
        );
      });

      it('has "## Quick Start" section', () => {
        assert.ok(
          content.includes("## Quick Start"),
          `${file} missing "## Quick Start" section`
        );
      });

      it('has "## API Reference" section', () => {
        assert.ok(
          content.includes("## API Reference"),
          `${file} missing "## API Reference" section`
        );
      });

      it("has at least 1 curl example", () => {
        assert.ok(
          /curl\s/.test(content),
          `${file} has no curl examples`
        );
      });

      it("has at least 1 Python code block", () => {
        assert.ok(
          content.includes("```python"),
          `${file} has no Python code blocks`
        );
      });

      it("has at least 1 TypeScript code block", () => {
        assert.ok(
          content.includes("```typescript"),
          `${file} has no TypeScript code blocks`
        );
      });

      it("is between 50-500 lines", () => {
        assert.ok(
          lines.length >= 50 && lines.length <= 500,
          `${file} has ${lines.length} lines (expected 50-500)`
        );
      });

      it("has no internal URL leaks", () => {
        const leakPatterns = [
          /\.consul/i,
          /internal\.telnyx/i,
          /clawdbot/i,
          /clawhub/i,
          /openclaw/i,
        ];
        for (const pattern of leakPatterns) {
          assert.ok(
            !pattern.test(content),
            `${file} contains internal URL leak matching ${pattern}`
          );
        }
      });
    });
  }
});
