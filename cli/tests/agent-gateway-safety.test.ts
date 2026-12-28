/** Mock-binary coverage for Agent Gateway safety policy wrappers. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const cliRoot = join(__dirname, "..");
const cliBin = join(cliRoot, "bin", "telnyx-agent.ts");

function setupFakeTelnyx(version = "0.37.0"): { logPath: string; env: NodeJS.ProcessEnv } {
  const tempDir = mkdtempSync(join(tmpdir(), "telnyx-agent-gateway-safety-"));
  const binDir = join(tempDir, "bin");
  const logPath = join(tempDir, "args.jsonl");
  const fakeTelnyx = join(binDir, "telnyx");
  mkdirSync(binDir, { recursive: true });

  writeFileSync(fakeTelnyx, `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log("telnyx version ${version}"); process.exit(0); }
fs.appendFileSync(process.env.TELNYX_FAKE_ARGS_LOG, JSON.stringify(args) + "\\n");
const command = args.filter((arg) => arg !== "--format" && arg !== "json" && arg !== "raw");
const group = command[0];
const action = command[1];
if (action === "list") {
  console.log(JSON.stringify({ data: [{ id: group + "-1", name: "baseline" }], meta: { total_results: 1 } }));
} else {
  console.log(JSON.stringify({ data: { group, action, id: "result-1" } }));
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

function runAgent(args: string[], env: NodeJS.ProcessEnv): { stdout: string; stderr: string; status: number } {
  const result = spawnSync(process.execPath, ["--import", "tsx", cliBin, ...args], {
    cwd: cliRoot,
    encoding: "utf8",
    env,
    timeout: 30_000,
  });
  return {
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    status: result.status ?? 1,
  };
}

function loggedArgs(logPath: string): string[][] {
  if (!existsSync(logPath)) return [];
  const contents = readFileSync(logPath, "utf8");
  assert.ok(contents.endsWith("\n"), "fake binary must write actual newline-terminated JSONL");
  assert.equal(contents.includes("\\n"), false, "fake binary must not write a literal backslash-n");
  return contents.trimEnd().split("\n").map((line) => JSON.parse(line) as string[]);
}

function assertSuccess(result: { stdout: string; stderr: string; status: number }): unknown {
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.stderr, "", "documented Agent Gateway safety flags must not warn");
  return JSON.parse(result.stdout);
}

describe("Agent Gateway safety commands", () => {
  it("forwards guardrail CRUD actions and preserves repeated generated --mode flags", () => {
    const fake = setupFakeTelnyx();
    assertSuccess(runAgent([
      "create-agent-gateway-guardrail", "--instance-id", "gateway-1", "--name", "mask-pii", "--type", "content_filter",
      "--mode", "before_request", "--mode", "after_request", "--always-on", "true",
      "--settings", '{"patterns":[{"name":"email","action":"mask"}]}', "--json",
    ], fake.env));
    assertSuccess(runAgent([
      "update-agent-gateway-guardrail", "--instance-id", "gateway-1", "--guardrail-id", "guardrail-1",
      "--mode", "before_request", "--always-on", "false", "--name", "mask-pii-v2",
      "--settings", '{"keywords":[{"keyword":"secret","action":"block"}]}', "--json",
    ], fake.env));
    assertSuccess(runAgent(["list-agent-gateway-guardrails", "--instance-id", "gateway-1", "--json"], fake.env));
    assertSuccess(runAgent([
      "delete-agent-gateway-guardrail", "--instance-id", "gateway-1", "--guardrail-id", "guardrail-1", "--confirm", "--json",
    ], fake.env));

    assert.deepEqual(loggedArgs(fake.logPath), [
      ["agent-gateways:guardrails", "create", "--instance-id", "gateway-1", "--mode", "before_request", "--mode", "after_request", "--name", "mask-pii", "--type", "content_filter", "--always-on", "true", "--settings", '{"patterns":[{"name":"email","action":"mask"}]}', "--format", "json"],
      ["agent-gateways:guardrails", "update", "--instance-id", "gateway-1", "--guardrail-id", "guardrail-1", "--always-on", "false", "--mode", "before_request", "--name", "mask-pii-v2", "--settings", '{"keywords":[{"keyword":"secret","action":"block"}]}', "--format", "json"],
      ["agent-gateways:guardrails", "list", "--instance-id", "gateway-1", "--format", "raw"],
      ["agent-gateways:guardrails", "delete", "--instance-id", "gateway-1", "--guardrail-id", "guardrail-1", "--format", "json"],
    ]);
  });

  it("forwards policy CRUD actions using the generated retrieve action and JSON object fields", () => {
    const fake = setupFakeTelnyx();
    assertSuccess(runAgent([
      "create-agent-gateway-policy", "--instance-id", "gateway-1", "--name", "baseline", "--base", "shared",
      "--description", "Mask personal data", "--guardrails", '{"add":["mask-pii"],"remove":[]}',
      "--model", "zai-org/GLM-5.3*", "--pipeline", '{"hook":"before_request","steps":[]}', "--json",
    ], fake.env));
    assertSuccess(runAgent(["get-agent-gateway-policy", "--instance-id", "gateway-1", "--name", "baseline", "--json"], fake.env));
    assertSuccess(runAgent([
      "update-agent-gateway-policy", "--instance-id", "gateway-1", "--name", "baseline",
      "--guardrails", '{"add":["mask-pii"],"remove":["legacy"]}', "--json",
    ], fake.env));
    assertSuccess(runAgent(["list-agent-gateway-policies", "--instance-id", "gateway-1", "--json"], fake.env));
    assertSuccess(runAgent([
      "delete-agent-gateway-policy", "--instance-id", "gateway-1", "--name", "baseline", "--confirm", "--json",
    ], fake.env));

    assert.deepEqual(loggedArgs(fake.logPath), [
      ["agent-gateways:policies", "create", "--instance-id", "gateway-1", "--name", "baseline", "--base", "shared", "--description", "Mask personal data", "--guardrails", '{"add":["mask-pii"],"remove":[]}', "--model", "zai-org/GLM-5.3*", "--pipeline", '{"hook":"before_request","steps":[]}', "--format", "json"],
      ["agent-gateways:policies", "retrieve", "--instance-id", "gateway-1", "--name", "baseline", "--format", "json"],
      ["agent-gateways:policies", "update", "--instance-id", "gateway-1", "--name", "baseline", "--guardrails", '{"add":["mask-pii"],"remove":["legacy"]}', "--format", "json"],
      ["agent-gateways:policies", "list", "--instance-id", "gateway-1", "--format", "raw"],
      ["agent-gateways:policies", "delete", "--instance-id", "gateway-1", "--name", "baseline", "--format", "json"],
    ]);
  });

  it("forwards policy attachment actions, including repeated generated --model flags", () => {
    const fake = setupFakeTelnyx();
    assertSuccess(runAgent([
      "create-agent-gateway-policy-attachment", "--instance-id", "gateway-1", "--policy", "baseline",
      "--default", "true", "--model", "zai-org/GLM-5.3*", "--model", "meta-llama/*", "--priority", "10", "--json",
    ], fake.env));
    assertSuccess(runAgent(["list-agent-gateway-policy-attachments", "--instance-id", "gateway-1", "--json"], fake.env));
    assertSuccess(runAgent([
      "delete-agent-gateway-policy-attachment", "--instance-id", "gateway-1", "--attachment-id", "attachment-1", "--confirm", "--json",
    ], fake.env));

    assert.deepEqual(loggedArgs(fake.logPath), [
      ["agent-gateways:policy-attachments", "create", "--instance-id", "gateway-1", "--policy", "baseline", "--default", "true", "--model", "zai-org/GLM-5.3*", "--model", "meta-llama/*", "--priority", "10", "--format", "json"],
      ["agent-gateways:policy-attachments", "list", "--instance-id", "gateway-1", "--format", "raw"],
      ["agent-gateways:policy-attachments", "delete", "--instance-id", "gateway-1", "--attachment-id", "attachment-1", "--format", "json"],
    ]);
  });

  it("rejects malformed safety payloads, missing required flags, and unconfirmed deletes before dispatch", () => {
    for (const args of [
      ["create-agent-gateway-guardrail", "--instance-id", "gateway-1", "--name", "mask-pii", "--type", "content_filter", "--json"],
      ["create-agent-gateway-guardrail", "--instance-id", "gateway-1", "--name", "mask-pii", "--type", "content_filter", "--mode", "before_request", "--settings", "[]", "--json"],
      ["create-agent-gateway-policy", "--instance-id", "gateway-1", "--name", "baseline", "--pipeline", "[]", "--json"],
      ["create-agent-gateway-policy-attachment", "--instance-id", "gateway-1", "--policy", "baseline", "--default", "sometimes", "--json"],
      ["delete-agent-gateway-policy", "--instance-id", "gateway-1", "--name", "baseline", "--json"],
    ]) {
      const fake = setupFakeTelnyx();
      const result = runAgent(args, fake.env);
      assert.notEqual(result.status, 0, args.join(" "));
      assert.ok(JSON.parse(result.stdout).error);
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }
  });

  it("requires Go CLI v0.37 before dispatch", () => {
    const fake = setupFakeTelnyx("0.36.0");
    const result = runAgent(["list-agent-gateway-policies", "--instance-id", "gateway-1", "--json"], fake.env);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /requires >= 0\.37\.0/);
    assert.match(result.stdout, /go install|TELNYX_CLI_PATH/);
    assert.deepEqual(loggedArgs(fake.logPath), []);
  });

  it("registers every safety command, documented flag, and capability metadata", () => {
    const help = runAgent(["help"], process.env);
    assert.equal(help.status, 0, help.stderr);
    for (const command of [
      "create-agent-gateway-guardrail", "update-agent-gateway-guardrail", "list-agent-gateway-guardrails", "delete-agent-gateway-guardrail",
      "create-agent-gateway-policy", "get-agent-gateway-policy", "update-agent-gateway-policy", "list-agent-gateway-policies", "delete-agent-gateway-policy",
      "create-agent-gateway-policy-attachment", "list-agent-gateway-policy-attachments", "delete-agent-gateway-policy-attachment",
    ]) assert.match(help.stdout, new RegExp(command));
    for (const flag of ["guardrail-id", "always-on", "settings", "guardrails", "pipeline", "policy", "default", "priority", "attachment-id"]) {
      assert.match(help.stdout, new RegExp(`--${flag}`));
    }

    const capabilities = assertSuccess(runAgent(["capabilities", "--json"], process.env)) as {
      api_capabilities: Record<string, Array<{ name: string; actions: string[] }>>;
      composite_commands: Array<{ name: string }>;
    };
    const gateway = capabilities.api_capabilities["🤖 AI"].find((capability) => capability.name === "Agent Gateway");
    if (!gateway) assert.fail("Agent Gateway capability must be present");
    for (const action of [
      "create_agent_gateway_guardrail", "update_agent_gateway_guardrail", "list_agent_gateway_guardrails", "delete_agent_gateway_guardrail",
      "create_agent_gateway_policy", "get_agent_gateway_policy", "update_agent_gateway_policy", "list_agent_gateway_policies", "delete_agent_gateway_policy",
      "create_agent_gateway_policy_attachment", "list_agent_gateway_policy_attachments", "delete_agent_gateway_policy_attachment",
    ]) assert.ok(gateway.actions.includes(action), `missing capability action ${action}`);
    assert.ok(capabilities.composite_commands.some((entry) => entry.name === "telnyx-agent create-agent-gateway-policy"));
  });
});
