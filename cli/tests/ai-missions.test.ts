/** Mock-binary coverage for the focused Telnyx Go CLI v0.40 AI Mission actions. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const cliRoot = join(__dirname, "..");
const repoRoot = join(cliRoot, "..");
const cliBin = join(cliRoot, "bin", "telnyx-agent.ts");

function setupFakeTelnyx(version = "0.40.0"): { logPath: string; env: NodeJS.ProcessEnv } {
  const tempDir = mkdtempSync(join(tmpdir(), "telnyx-agent-ai-missions-"));
  const binDir = join(tempDir, "bin");
  const logPath = join(tempDir, "args.jsonl");
  const fakeTelnyx = join(binDir, "telnyx");
  mkdirSync(binDir, { recursive: true });

  writeFileSync(fakeTelnyx, `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("telnyx version ${version}"); process.exit(0); }
fs.appendFileSync(process.env.TELNYX_FAKE_ARGS_LOG, JSON.stringify(args) + "\\n");
function flag(name) { const index = args.indexOf(name); return index < 0 ? undefined : args[index + 1]; }
function jsonFlag(name) { const value = flag(name); return value === undefined ? undefined : JSON.parse(value); }
const resource = args[0];
const action = args[1];
if (resource === "ai:missions" && action === "list") {
  console.log(JSON.stringify({ data: [{ id: "mission-1", name: "Triage" }, { id: "mission-2", name: "Billing" }], meta: { page_number: 2, page_size: 25 } }));
} else if (resource === "ai:missions:runs" && action === "list") {
  console.log(JSON.stringify({ data: [{ id: "run-1", status: "running" }, { id: "run-2", status: "succeeded" }], meta: { page_number: 1, page_size: 20 } }));
} else if (resource === "ai:missions:runs:events" && action === "list") {
  console.log(JSON.stringify({ data: [{ id: "event-1", type: "tool_call" }, { id: "event-2", type: "message" }], meta: { page_number: 1, page_size: 50 } }));
} else if (resource === "ai:missions:runs:events" && action === "get-event-details") {
  console.log(JSON.stringify({ data: { id: flag("--event-id"), type: "tool_call", payload: { tool: "lookup" } } }));
} else if (resource === "ai:missions:runs") {
  console.log(JSON.stringify({ data: { id: flag("--run-id") || "run-created", mission_id: flag("--mission-id"), status: action === "pause-run" ? "paused" : action === "resume-run" ? "running" : action === "cancel-run" ? "cancelled" : "pending", input: jsonFlag("--input"), metadata: jsonFlag("--metadata") } }));
} else if (resource === "ai:missions") {
  console.log(JSON.stringify({ data: { id: flag("--mission-id") || "mission-created", name: flag("--name") || "Triage", description: flag("--description"), execution_mode: flag("--execution-mode"), instructions: flag("--instructions"), metadata: jsonFlag("--metadata"), model: flag("--model") } }));
} else {
  console.error("unexpected command: " + args.join(" "));
  process.exit(2);
}
`);
  chmodSync(fakeTelnyx, 0o755);
  return {
    logPath,
    env: {
      ...process.env,
      TELNYX_CLI_PATH: fakeTelnyx,
      TELNYX_FAKE_ARGS_LOG: logPath,
      TELNYX_API_KEY: "KEY_fake_test",
    },
  };
}

function runAgent(args: string[], env: NodeJS.ProcessEnv = process.env): { stdout: string; stderr: string; status: number } {
  const result = spawnSync(process.execPath, ["--import", "tsx", cliBin, ...args], {
    cwd: cliRoot,
    encoding: "utf8",
    env,
    timeout: 30_000,
  });
  return { stdout: result.stdout ?? "", stderr: result.stderr ?? "", status: result.status ?? 1 };
}

function loggedArgs(logPath: string): string[][] {
  if (!existsSync(logPath)) return [];
  const contents = readFileSync(logPath, "utf8");
  assert.ok(contents.endsWith("\n"), "fake binary JSONL must terminate with one real newline");
  assert.ok(!contents.endsWith("\n\n"), "fake binary JSONL must not append a blank record");
  assert.equal(contents.includes("\\n"), false, "fake binary must not write a literal backslash-n");
  return contents.trimEnd().split("\n").map((line) => JSON.parse(line) as string[]);
}

describe("AI Mission focused actions", () => {
  it("maps definition creation and updates to exact Go v0.40 nested command names", () => {
    const fake = setupFakeTelnyx();
    const metadata = '{"team":"support"}';
    const create = runAgent([
      "create-ai-mission", "--name", "Triage", "--description", "Classify tickets",
      "--execution-mode", "managed", "--instructions", "Route urgent tickets first",
      "--metadata", metadata, "--model", "openai/gpt-4.1", "--json",
    ], fake.env);
    const update = runAgent([
      "update-ai-mission", "--mission-id", "mission-1", "--name", "Priority triage",
      "--execution-mode", "external", "--metadata", metadata, "--json",
    ], fake.env);

    assert.equal(create.status, 0, create.stderr);
    assert.equal(update.status, 0, update.stderr);
    assert.deepEqual(JSON.parse(create.stdout), {
      mission_id: "mission-created",
      ai_mission: {
        id: "mission-created", name: "Triage", description: "Classify tickets", execution_mode: "managed",
        instructions: "Route urgent tickets first", metadata: { team: "support" }, model: "openai/gpt-4.1",
      },
    });
    assert.equal(JSON.parse(update.stdout).mission_id, "mission-1");
    assert.deepEqual(loggedArgs(fake.logPath), [
      ["ai:missions", "create", "--name", "Triage", "--description", "Classify tickets", "--execution-mode", "managed", "--instructions", "Route urgent tickets first", "--metadata", metadata, "--model", "openai/gpt-4.1", "--format", "json"],
      ["ai:missions", "update-mission", "--mission-id", "mission-1", "--execution-mode", "external", "--metadata", metadata, "--name", "Priority triage", "--format", "json"],
    ]);
  });

  it("maps mission, run, and event reads with raw list envelopes", () => {
    const fake = setupFakeTelnyx();
    const commands: Array<[string[], (output: any) => void]> = [
      [["get-ai-mission", "--mission-id", "mission-1", "--json"], (output) => assert.equal(output.mission_id, "mission-1")],
      [["list-ai-missions", "--page-number", "2", "--page-size", "25", "--max-items", "1", "--json"], (output) => assert.deepEqual(output.ai_missions.map((mission: { id: string }) => mission.id), ["mission-1"])],
      [["create-ai-mission-run", "--mission-id", "mission-1", "--input", '{"request":"Refund"}', "--metadata", '{"source":"email"}', "--json"], (output) => assert.equal(output.run_id, "run-created")],
      [["get-ai-mission-run", "--mission-id", "mission-1", "--run-id", "run-1", "--json"], (output) => assert.equal(output.run_id, "run-1")],
      [["list-ai-mission-runs", "--mission-id", "mission-1", "--page-number", "1", "--page-size", "20", "--status", "running", "--max-items", "1", "--json"], (output) => assert.deepEqual(output.ai_mission_runs.map((run: { id: string }) => run.id), ["run-1"])],
      [["list-ai-mission-run-events", "--mission-id", "mission-1", "--run-id", "run-1", "--agent-id", "agent-1", "--page-number", "1", "--page-size", "50", "--step-id", "step-1", "--type", "tool_call", "--max-items", "1", "--json"], (output) => assert.deepEqual(output.ai_mission_run_events.map((event: { id: string }) => event.id), ["event-1"])],
      [["get-ai-mission-run-event", "--mission-id", "mission-1", "--run-id", "run-1", "--event-id", "event-1", "--json"], (output) => assert.equal(output.ai_mission_run_event.payload.tool, "lookup")],
    ];
    for (const [args, verify] of commands) {
      const result = runAgent(args, fake.env);
      assert.equal(result.status, 0, `${args[0]}: ${result.stderr}`);
      assert.equal(result.stderr, "", `${args[0]} must not warn for documented flags`);
      verify(JSON.parse(result.stdout));
    }
    assert.deepEqual(loggedArgs(fake.logPath), [
      ["ai:missions", "retrieve", "--mission-id", "mission-1", "--format", "json"],
      ["ai:missions", "list", "--page-number", "2", "--page-size", "25", "--format", "raw"],
      ["ai:missions:runs", "create", "--mission-id", "mission-1", "--input", '{"request":"Refund"}', "--metadata", '{"source":"email"}', "--format", "json"],
      ["ai:missions:runs", "retrieve", "--mission-id", "mission-1", "--run-id", "run-1", "--format", "json"],
      ["ai:missions:runs", "list", "--mission-id", "mission-1", "--page-number", "1", "--page-size", "20", "--status", "running", "--format", "raw"],
      ["ai:missions:runs:events", "list", "--mission-id", "mission-1", "--run-id", "run-1", "--agent-id", "agent-1", "--page-number", "1", "--page-size", "50", "--step-id", "step-1", "--type", "tool_call", "--format", "raw"],
      ["ai:missions:runs:events", "get-event-details", "--mission-id", "mission-1", "--run-id", "run-1", "--event-id", "event-1", "--format", "json"],
    ]);
  });

  it("maps pause, resume, cancel, and confirmed deletion", () => {
    const fake = setupFakeTelnyx();
    for (const [command, expected] of [["pause-ai-mission-run", "paused"], ["resume-ai-mission-run", "running"], ["cancel-ai-mission-run", "cancelled"]] as const) {
      const result = runAgent([command, "--mission-id", "mission-1", "--run-id", "run-1", "--json"], fake.env);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(JSON.parse(result.stdout).ai_mission_run.status, expected);
    }
    const deleted = runAgent(["delete-ai-mission", "--mission-id", "mission-1", "--confirm", "--json"], fake.env);
    assert.equal(deleted.status, 0, deleted.stderr);
    assert.deepEqual(JSON.parse(deleted.stdout), { mission_id: "mission-1", deleted: true });
    assert.deepEqual(loggedArgs(fake.logPath), [
      ["ai:missions:runs", "pause-run", "--mission-id", "mission-1", "--run-id", "run-1", "--format", "json"],
      ["ai:missions:runs", "resume-run", "--mission-id", "mission-1", "--run-id", "run-1", "--format", "json"],
      ["ai:missions:runs", "cancel-run", "--mission-id", "mission-1", "--run-id", "run-1", "--format", "json"],
      ["ai:missions", "delete-mission", "--mission-id", "mission-1", "--format", "json"],
    ]);
  });

  it("requires delete confirmation and validates IDs and JSON before dispatch", () => {
    const invalidCases = [
      ["delete-ai-mission", "--mission-id", "mission-1", "--json"],
      ["get-ai-mission", "--mission-id", "", "--json"],
      ["get-ai-mission-run", "--mission-id", "mission-1", "--json"],
      ["get-ai-mission-run-event", "--mission-id", "mission-1", "--run-id", "run-1", "--json"],
      ["create-ai-mission", "--name", "Triage", "--metadata", "[]", "--json"],
      ["create-ai-mission", "--name", "Triage", "--execution-mode", "inline", "--json"],
      ["create-ai-mission-run", "--mission-id", "mission-1", "--input", "[]", "--json"],
      ["update-ai-mission", "--mission-id", "mission-1", "--json"],
      ["list-ai-missions", "--page-size", "101", "--json"],
    ];
    for (const args of invalidCases) {
      const fake = setupFakeTelnyx();
      const result = runAgent(args, fake.env);
      assert.notEqual(result.status, 0, args.join(" "));
      assert.ok(JSON.parse(result.stdout).error, args.join(" "));
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }
  });

  it("requires Go CLI v0.40 before any mission dispatch", () => {
    const fake = setupFakeTelnyx("0.39.9");
    const result = runAgent(["get-ai-mission", "--mission-id", "mission-1", "--json"], fake.env);
    assert.notEqual(result.status, 0);
    assert.match(JSON.parse(result.stdout).error, /0\.39\.9/);
    assert.match(JSON.parse(result.stdout).error, /requires >= 0\.40\.0/);
    assert.deepEqual(loggedArgs(fake.logPath), []);
  });

  it("registers the focused mission surface in help, capabilities, and agent discovery", () => {
    const commands = [
      "create-ai-mission", "get-ai-mission", "list-ai-missions", "update-ai-mission", "delete-ai-mission",
      "create-ai-mission-run", "get-ai-mission-run", "list-ai-mission-runs", "pause-ai-mission-run",
      "resume-ai-mission-run", "cancel-ai-mission-run", "list-ai-mission-run-events", "get-ai-mission-run-event",
    ];
    const help = runAgent(["help"]);
    assert.equal(help.status, 0, help.stderr);
    for (const command of commands) assert.match(help.stdout, new RegExp(command));
    for (const flag of ["mission-id", "run-id", "event-id", "execution-mode"]) assert.match(help.stdout, new RegExp(`--${flag}`));

    const capabilitiesResult = runAgent(["capabilities", "--json"]);
    assert.equal(capabilitiesResult.status, 0, capabilitiesResult.stderr);
    const capabilities = JSON.parse(capabilitiesResult.stdout);
    const missions = capabilities.api_capabilities["🤖 AI"].find((entry: { name: string }) => entry.name === "AI Missions");
    assert.deepEqual(missions.actions, [
      "create_ai_mission", "get_ai_mission", "list_ai_missions", "update_ai_mission", "delete_ai_mission",
      "create_ai_mission_run", "get_ai_mission_run", "list_ai_mission_runs", "pause_ai_mission_run",
      "resume_ai_mission_run", "cancel_ai_mission_run", "list_ai_mission_run_events", "get_ai_mission_run_event",
    ]);
    const advertised = capabilities.composite_commands.map((entry: { name: string }) => entry.name);
    for (const command of commands) assert.ok(advertised.includes(`telnyx-agent ${command}`));

    const manifest = JSON.parse(readFileSync(join(repoRoot, "agent.json"), "utf8"));
    for (const command of commands) assert.ok(manifest.cli.commands.includes(command));
  });
});
