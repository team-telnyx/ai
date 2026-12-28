/**
 * Mock-binary coverage for direct AI assistant lifecycle actions.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const cliRoot = join(__dirname, "..");
const cliBin = join(cliRoot, "bin", "telnyx-agent.ts");

function setupFakeTelnyx(options: { captureStdin?: boolean; version?: string } = {}): {
  logPath: string;
  requestLogPath: string;
  env: NodeJS.ProcessEnv;
} {
  const tempDir = mkdtempSync(join(tmpdir(), "telnyx-agent-ai-assistants-"));
  const binDir = join(tempDir, "bin");
  const logPath = join(tempDir, "args.jsonl");
  const requestLogPath = join(tempDir, "requests.jsonl");
  const fakeTelnyx = join(binDir, "telnyx");
  mkdirSync(binDir, { recursive: true });

  writeFileSync(
    fakeTelnyx,
    `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args[0] === "--version") { console.log(${JSON.stringify(`telnyx version ${options.version ?? "0.27.0"}`)}); process.exit(0); }
fs.appendFileSync(process.env.TELNYX_FAKE_ARGS_LOG, JSON.stringify(args) + "\\n");
function flag(name) { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; }
function flags(name) {
  const values = [];
  for (let index = 0; index < args.length; index++) {
    if (args[index] === name && args[index + 1] !== undefined) values.push(args[index + 1]);
  }
  return values;
}
function equalsFlag(name) { const item = args.find((arg) => arg.startsWith(name + "=")); return item && item.slice(name.length + 1); }
function requestBody() {
  let body = {};
  if (process.env.TELNYX_FAKE_CAPTURE_STDIN === "1") {
    const stdin = fs.readFileSync(0, "utf8");
    if (stdin) body = JSON.parse(stdin);
  }
  function set(name, key) { const value = flag(name); if (value !== undefined) body[key] = value; }
  set("--name", "name");
  set("--instructions", "instructions");
  set("--description", "description");
  set("--model", "model");
  set("--greeting", "greeting");
  set("--version-name", "version_name");
  const insightModel = flag("--insight-settings.model");
  const piiRedaction = flag("--privacy-settings.pii-redaction");
  if (insightModel !== undefined) {
    body.insight_settings = { ...(body.insight_settings || {}), model: insightModel };
  }
  if (piiRedaction !== undefined) {
    body.privacy_settings = { ...(body.privacy_settings || {}), pii_redaction: piiRedaction };
  }
  const tags = flags("--tag");
  const toolIds = flags("--tool-id");
  const a2aAgents = flags("--a2a-agent").map((value) => JSON.parse(value));
  if (tags.length > 0) body.tags = tags;
  if (toolIds.length > 0) body.tool_ids = toolIds;
  if (a2aAgents.length > 0) body.a2a_agents = a2aAgents;
  const fallbackDestination = flag("--telephony-settings.fallback-destination");
  if (fallbackDestination !== undefined) {
    body.telephony_settings = { ...(body.telephony_settings || {}), fallback_destination: fallbackDestination };
  }
  const promoteToMain = equalsFlag("--promote-to-main");
  if (promoteToMain !== undefined) body.promote_to_main = promoteToMain === "true";
  return body;
}
function logRequest(method, body) {
  fs.appendFileSync(process.env.TELNYX_FAKE_REQUEST_LOG, JSON.stringify({ method, body }) + "\\n");
}

if (!["ai:assistants", "ai:assistants:tests", "ai:assistants:tests:runs", "ai:assistants:tests:test-suites", "ai:assistants:versions", "ai:assistants:tools"].includes(args[0])) {
  console.error("unexpected fake telnyx invocation: " + args.join(" "));
  process.exit(2);
} else if (args[0] === "ai:assistants" && args[1] === "list") {
  console.log(JSON.stringify({
    data: [
      { id: "assistant-1", name: "Concierge", instructions: "Help callers", model: "model-one", greeting: "Hello" },
      { id: "assistant-2", name: "Scheduler", instructions: "Book visits", model: "model-two", greeting: null }
    ],
    meta: { total_results: 2 }
  }));
} else if (args[0] === "ai:assistants" && args[1] === "create") {
  const body = requestBody();
  logRequest("POST", body);
  console.log(JSON.stringify({ data: { id: "assistant-created", ...body } }));
} else if (args[0] === "ai:assistants" && args[1] === "retrieve") {
  console.log(JSON.stringify({ data: {
    id: flag("--assistant-id"),
    name: "Concierge",
    instructions: "Help callers",
    model: "model-one",
    greeting: "Hello"
  } }));
} else if (args[0] === "ai:assistants" && args[1] === "update") {
  const body = requestBody();
  logRequest("POST", body);
  console.log(JSON.stringify({ data: {
    id: flag("--assistant-id"),
    name: "Concierge",
    instructions: "Help callers",
    model: "model-one",
    ...body
  } }));
} else if (args[0] === "ai:assistants" && args[1] === "delete") {
  console.log(JSON.stringify({ data: { id: flag("--assistant-id") } }));
} else if (args[0] === "ai:assistants" && args[1] === "chat") {
  console.log(JSON.stringify({ data: { content: "Assistant reply" } }));
} else if (args[0] === "ai:assistants" && args[1] === "send-sms") {
  console.log(JSON.stringify({ data: { conversation_id: "conversation-sms" } }));
} else if (args[0] === "ai:assistants" && args[1] === "whatsapp") {
  console.log(JSON.stringify({ data: { conversation_id: "conversation-whatsapp", status: "started" } }));
} else if (args[0] === "ai:assistants:tests:runs" && args[1] === "trigger") {
  console.log(JSON.stringify({ data: { test_id: flag("--test-id"), run_id: "run-triggered", status: "pending" } }));
} else if (args[0] === "ai:assistants:tests:runs" && args[1] === "retrieve") {
  console.log(JSON.stringify({ data: { test_id: flag("--test-id"), run_id: flag("--run-id"), status: "passed" } }));
} else if (args[0] === "ai:assistants:tests:runs" && args[1] === "list") {
  console.log(JSON.stringify({
    data: [
      { test_id: flag("--test-id"), run_id: "run-1", status: "passed" },
      { test_id: flag("--test-id"), run_id: "run-2", status: "failed" }
    ],
    meta: { total_results: 2 }
  }));
} else if (args[0] === "ai:assistants:tests" && args[1] === "create") {
  console.log(JSON.stringify({ data: {
    id: "test-created", destination: flag("--destination"), instructions: flag("--instructions"), name: flag("--name"),
    rubric: flags("--rubric").map((value) => JSON.parse(value)), test_suite: flag("--test-suite")
  } }));
} else if (args[0] === "ai:assistants:tests" && args[1] === "retrieve") {
  console.log(JSON.stringify({ data: { id: flag("--test-id"), name: "Support eval", test_suite: "regression" } }));
} else if (args[0] === "ai:assistants:tests" && args[1] === "update") {
  console.log(JSON.stringify({ data: { id: flag("--test-id"), name: flag("--name") || "Support eval", test_suite: flag("--test-suite") } }));
} else if (args[0] === "ai:assistants:tests" && args[1] === "list") {
  console.log(JSON.stringify({ data: [
    { id: "test-1", name: "Support eval", test_suite: "regression" },
    { id: "test-2", name: "Billing eval", test_suite: "smoke" }
  ], meta: { total_results: 2 } }));
} else if (args[0] === "ai:assistants:tests" && args[1] === "delete") {
  console.log(JSON.stringify({ data: { id: flag("--test-id") } }));
} else if (args[0] === "ai:assistants:tests:test-suites" && args[1] === "list") {
  console.log(JSON.stringify({ data: ["regression", "smoke"] }));
} else if (args[0] === "ai:assistants:versions" && args[1] === "retrieve") {
  console.log(JSON.stringify({ data: { id: flag("--assistant-id"), version_id: flag("--version-id"), name: "Version one" } }));
} else if (args[0] === "ai:assistants:versions" && args[1] === "list") {
  console.log(JSON.stringify({ data: [
    { id: "version-1", name: "Version one" }, { id: "version-2", name: "Version two" }
  ] }));
} else if (args[0] === "ai:assistants:versions" && args[1] === "update") {
  console.log(JSON.stringify({ data: { id: flag("--version-id"), name: flag("--name") || "Version one" } }));
} else if (args[0] === "ai:assistants:versions" && args[1] === "delete") {
  console.log(JSON.stringify({ data: { id: flag("--version-id") } }));
} else if (args[0] === "ai:assistants:versions" && args[1] === "promote") {
  console.log(JSON.stringify({ data: { id: flag("--version-id"), name: "Version one", status: "main" } }));
} else if (args[0] === "ai:assistants:tools" && args[1] === "test") {
  console.log(JSON.stringify({ data: { success: true, status_code: 200, response: "ok" } }));
} else {
  console.error("unexpected fake telnyx invocation: " + args.join(" "));
  process.exit(2);
}
`,
  );
  chmodSync(fakeTelnyx, 0o755);

  return {
    logPath,
    requestLogPath,
    env: {
      ...process.env,
      TELNYX_CLI_PATH: fakeTelnyx,
      TELNYX_FAKE_ARGS_LOG: logPath,
      TELNYX_FAKE_REQUEST_LOG: requestLogPath,
      TELNYX_FAKE_CAPTURE_STDIN: options.captureStdin ? "1" : "0",
      TELNYX_API_KEY: "KEY_fake_test",
    },
  };
}

function runAgent(
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): { stdout: string; stderr: string; status: number } {
  try {
    const stdout = execFileSync(process.execPath, ["--import", "tsx", cliBin, ...args], {
      cwd: cliRoot,
      encoding: "utf8",
      env,
      timeout: 30_000,
    });
    return { stdout, stderr: "", status: 0 };
  } catch (err: any) {
    return {
      stdout: err.stdout?.toString() ?? "",
      stderr: err.stderr?.toString() ?? "",
      status: err.status ?? 1,
    };
  }
}

function loggedArgs(logPath: string): string[][] {
  if (!existsSync(logPath)) return [];
  const contents = readFileSync(logPath, "utf8");
  assert.ok(contents.endsWith("\n"), "fake binary should terminate each JSON record with one newline");
  assert.ok(!contents.endsWith("\n\n"), "fake binary should not write a blank JSONL record");
  return contents.trimEnd().split("\n").map((line) => JSON.parse(line) as string[]);
}

function loggedRequests(logPath: string): Array<{ method: string; body: Record<string, unknown> }> {
  if (!existsSync(logPath)) return [];
  const contents = readFileSync(logPath, "utf8");
  assert.ok(contents.endsWith("\n"), "fake request log should terminate each JSON record with one newline");
  assert.ok(!contents.endsWith("\n\n"), "fake request log should not write a blank JSONL record");
  return contents.trimEnd().split("\n").map((line) => JSON.parse(line));
}

function assertFlag(args: string[], flag: string, value: string): void {
  const index = args.indexOf(flag);
  assert.notEqual(index, -1, `expected ${flag} in ${args.join(" ")}`);
  assert.equal(args[index + 1], value);
}

function assertFlagValues(args: string[], flag: string, values: string[]): void {
  const actual = args.flatMap((arg, index) => arg === flag ? [args[index + 1]] : []);
  assert.deepEqual(actual, values, `expected repeated ${flag} values in ${args.join(" ")}`);
}

describe("AI assistant lifecycle action commands", () => {
  it("lists assistants using the exact generated command and stable list JSON", () => {
    const fake = setupFakeTelnyx();
    const result = runAgent(["list-ai-assistants", "--json"], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      count: 2,
      ai_assistants: [
        { id: "assistant-1", name: "Concierge", instructions: "Help callers", model: "model-one", greeting: "Hello" },
        { id: "assistant-2", name: "Scheduler", instructions: "Book visits", model: "model-two", greeting: null },
      ],
      meta: { total_results: 2 },
    });

    const [args] = loggedArgs(fake.logPath);
    assert.deepEqual(args, ["ai:assistants", "list", "--format", "raw"]);
  });

  it("creates an assistant and maps useful scalar, nested, object, and array fields", () => {
    const fake = setupFakeTelnyx();
    const dynamicVariables = '{"customer_name":"friend"}';
    const result = runAgent([
      "create-ai-assistant",
      "--name", "Concierge",
      "--instructions", "Help callers",
      "--description", "Front desk",
      "--model", "model-one",
      "--greeting", "Hello",
      "--voice", "Telnyx.KokoroTTS.af_heart",
      "--transcription-model", "deepgram/flux",
      "--transcription-language", "en",
      "--dynamic-variables", dynamicVariables,
      "--dynamic-variables-webhook-url", "https://example.com/variables",
      "--dynamic-variables-webhook-timeout-ms", "2500",
      "--tags", "front-desk,production",
      "--tool-ids", "tool-1,tool-2",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.stdout);
    assert.equal(output.assistant_id, "assistant-created");
    assert.equal(output.ai_assistant.name, "Concierge");
    assert.deepEqual(output.ai_assistant.tags, ["front-desk", "production"]);
    assert.deepEqual(output.ai_assistant.tool_ids, ["tool-1", "tool-2"]);

    const [args] = loggedArgs(fake.logPath);
    assert.deepEqual(args.slice(0, 2), ["ai:assistants", "create"]);
    assertFlag(args, "--name", "Concierge");
    assertFlag(args, "--instructions", "Help callers");
    assertFlag(args, "--description", "Front desk");
    assertFlag(args, "--model", "model-one");
    assertFlag(args, "--greeting", "Hello");
    assertFlag(args, "--voice-settings.voice", "Telnyx.KokoroTTS.af_heart");
    assertFlag(args, "--transcription.model", "deepgram/flux");
    assertFlag(args, "--transcription.language", "en");
    assertFlag(args, "--dynamic-variables", dynamicVariables);
    assertFlag(args, "--dynamic-variables-webhook-url", "https://example.com/variables");
    assertFlag(args, "--dynamic-variables-webhook-timeout-ms", "2500");
    assertFlagValues(args, "--tag", ["front-desk", "production"]);
    assertFlagValues(args, "--tool-id", ["tool-1", "tool-2"]);
    assertFlag(args, "--format", "json");

    const [request] = loggedRequests(fake.requestLogPath);
    assert.deepEqual(request.body.tags, ["front-desk", "production"]);
    assert.deepEqual(request.body.tool_ids, ["tool-1", "tool-2"]);
  });

  it("forwards repeatable A2A JSON objects and the abnormal-end fallback destination exactly on create", () => {
    const fake = setupFakeTelnyx({ version: "0.32.0" });
    const billingAgent = '{ "name": "billing", "url": "https://billing.example.com" }';
    const schedulingAgent = '{"name":"scheduling","url":"https://scheduling.example.com","async":true}';
    const result = runAgent([
      "create-ai-assistant",
      "--name", "Concierge",
      "--instructions", "Delegate specialist work",
      "--a2a-agent", billingAgent,
      "--a2a-agent", schedulingAgent,
      "--fallback-destination", "sip:support@example.com",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(loggedArgs(fake.logPath), [[
      "ai:assistants", "create",
      "--name", "Concierge",
      "--instructions", "Delegate specialist work",
      "--a2a-agent", billingAgent,
      "--a2a-agent", schedulingAgent,
      "--telephony-settings.fallback-destination", "sip:support@example.com",
      "--format", "json",
    ]]);
    const [request] = loggedRequests(fake.requestLogPath);
    assert.deepEqual(request.body.a2a_agents, [JSON.parse(billingAgent), JSON.parse(schedulingAgent)]);
    assert.deepEqual(request.body.telephony_settings, { fallback_destination: "sip:support@example.com" });
  });

  it("maps v0.34 insight and PII controls to the exact nested create flags", () => {
    const fake = setupFakeTelnyx({ version: "0.34.0" });
    const result = runAgent([
      "create-ai-assistant",
      "--name", "Concierge",
      "--instructions", "Help callers",
      "--insight-model", "zai-org/GLM-5.3-Flash",
      "--pii-redaction", "redact",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(loggedArgs(fake.logPath), [[
      "ai:assistants", "create",
      "--name", "Concierge",
      "--instructions", "Help callers",
      "--insight-settings.model", "zai-org/GLM-5.3-Flash",
      "--privacy-settings.pii-redaction", "redact",
      "--format", "json",
    ]]);
    const [request] = loggedRequests(fake.requestLogPath);
    assert.deepEqual(request.body.insight_settings, { model: "zai-org/GLM-5.3-Flash" });
    assert.deepEqual(request.body.privacy_settings, { pii_redaction: "redact" });
  });

  it("updates repeated A2A JSON objects and the abnormal-end fallback destination", () => {
    const fake = setupFakeTelnyx({ version: "0.32.0" });
    const billingAgent = '{"name":"billing","url":"https://billing.example.com"}';
    const schedulingAgent = '{"name":"scheduling","url":"https://scheduling.example.com"}';
    const result = runAgent([
      "update-ai-assistant",
      "--id", "assistant-1",
      "--a2a-agent", billingAgent,
      "--a2a-agent", schedulingAgent,
      "--fallback-destination", "+13125550100",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(loggedArgs(fake.logPath), [[
      "ai:assistants", "update",
      "--assistant-id", "assistant-1",
      "--a2a-agent", billingAgent,
      "--a2a-agent", schedulingAgent,
      "--telephony-settings.fallback-destination", "+13125550100",
      "--format", "json",
    ]]);
  });

  it("maps v0.34 insight and PII controls to the exact nested update flags", () => {
    const fake = setupFakeTelnyx({ version: "0.34.0" });
    const result = runAgent([
      "update-ai-assistant",
      "--id", "assistant-1",
      "--insight-model", "meta-llama/Llama-3.3-70B-Instruct",
      "--pii-redaction", "disabled",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(loggedArgs(fake.logPath), [[
      "ai:assistants", "update",
      "--assistant-id", "assistant-1",
      "--insight-settings.model", "meta-llama/Llama-3.3-70B-Instruct",
      "--privacy-settings.pii-redaction", "disabled",
      "--format", "json",
    ]]);
    const [request] = loggedRequests(fake.requestLogPath);
    assert.deepEqual(request.body.insight_settings, { model: "meta-llama/Llama-3.3-70B-Instruct" });
    assert.deepEqual(request.body.privacy_settings, { pii_redaction: "disabled" });
  });

  it("clears all A2A agents through an explicit update-only flag", () => {
    const fake = setupFakeTelnyx({ captureStdin: true, version: "0.32.0" });
    const result = runAgent([
      "update-ai-assistant",
      "--id", "assistant-1",
      "--clear-a2a-agents",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    const [args] = loggedArgs(fake.logPath);
    assert.equal(args.includes("--a2a-agent"), false);
    assert.equal(args.includes("--clear-a2a-agents"), false);
    const [request] = loggedRequests(fake.requestLogPath);
    assert.deepEqual(request.body, { a2a_agents: [] });
  });

  it("requires Go CLI v0.32 before dispatching each new assistant control", () => {
    const guardedCases = [
      [
        "create-ai-assistant", "--name", "Concierge", "--instructions", "Delegate specialist work",
        "--a2a-agent", '{"name":"billing","url":"https://billing.example.com"}', "--json",
      ],
      [
        "create-ai-assistant", "--name", "Concierge", "--instructions", "Handle calls",
        "--fallback-destination", "sip:support@example.com", "--json",
      ],
      ["update-ai-assistant", "--id", "assistant-1", "--clear-a2a-agents", "--json"],
    ];

    for (const args of guardedCases) {
      const fake = setupFakeTelnyx({ version: "0.31.0" });
      const result = runAgent(args, fake.env);
      assert.equal(result.status, 1);
      assert.match(JSON.parse(result.stdout).error, /requires >= 0\.32\.0/);
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }
  });

  it("requires Go CLI v0.34 before dispatching insight and PII controls", () => {
    const guardedCases = [
      [
        "create-ai-assistant", "--name", "Concierge", "--instructions", "Help callers",
        "--insight-model", "zai-org/GLM-5.3-Flash", "--json",
      ],
      ["update-ai-assistant", "--id", "assistant-1", "--pii-redaction", "redact", "--json"],
    ];

    for (const args of guardedCases) {
      const fake = setupFakeTelnyx({ version: "0.33.0" });
      const result = runAgent(args, fake.env);
      assert.equal(result.status, 1);
      assert.match(JSON.parse(result.stdout).error, /requires >= 0\.34\.0/);
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }
  });

  it("keeps existing assistant fields compatible with Go CLI versions before v0.32", () => {
    const fake = setupFakeTelnyx({ version: "0.31.0" });
    const result = runAgent([
      "create-ai-assistant",
      "--name", "Concierge",
      "--instructions", "Help callers",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(loggedArgs(fake.logPath), [[
      "ai:assistants", "create",
      "--name", "Concierge",
      "--instructions", "Help callers",
      "--format", "json",
    ]]);
  });

  it("rejects invalid A2A and fallback controls before dispatch", () => {
    const invalidCases = [
      ["create-ai-assistant", "--name", "Concierge", "--instructions", "Help", "--a2a-agent", "[]", "--json"],
      ["update-ai-assistant", "--id", "assistant-1", "--a2a-agent", "not-json", "--json"],
      ["create-ai-assistant", "--name", "Concierge", "--instructions", "Help", "--fallback-destination", "--json"],
      ["create-ai-assistant", "--name", "Concierge", "--instructions", "Help", "--clear-a2a-agents", "--json"],
      ["update-ai-assistant", "--id", "assistant-1", "--a2a-agent", '{"name":"billing"}', "--clear-a2a-agents", "--json"],
      ["create-ai-assistant", "--name", "Concierge", "--instructions", "Help", "--insight-model", "model-one", "--json"],
      ["update-ai-assistant", "--id", "assistant-1", "--pii-redaction", "enabled", "--json"],
    ];

    for (const args of invalidCases) {
      const fake = setupFakeTelnyx();
      const result = runAgent(args, fake.env);
      assert.notEqual(result.status, 0, `expected ${args.join(" ")} to fail`);
      assert.ok(JSON.parse(result.stdout).error);
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }
  });

  it("reports the documented insight-model and pii-redaction enums before dispatch", () => {
    const invalidCases = [
      [
        ["create-ai-assistant", "--name", "Concierge", "--instructions", "Help", "--insight-model", "model-one", "--json"],
        "--insight-model must be one of: zai-org/GLM-5.3-Flash, meta-llama/Llama-3.3-70B-Instruct",
      ],
      [
        ["update-ai-assistant", "--id", "assistant-1", "--pii-redaction", "enabled", "--json"],
        "--pii-redaction must be one of: disabled, redact",
      ],
    ] as const;

    for (const [args, expectedError] of invalidCases) {
      const fake = setupFakeTelnyx();
      const result = runAgent([...args], fake.env);
      assert.notEqual(result.status, 0, `expected ${args.join(" ")} to fail`);
      assert.equal(JSON.parse(result.stdout).error, expectedError);
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }
  });

  it("gets one assistant through ai:assistants retrieve", () => {
    const fake = setupFakeTelnyx();
    const result = runAgent(["get-ai-assistant", "--id", "assistant-1", "--json"], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      assistant_id: "assistant-1",
      ai_assistant: {
        id: "assistant-1",
        name: "Concierge",
        instructions: "Help callers",
        model: "model-one",
        greeting: "Hello",
      },
    });

    const [args] = loggedArgs(fake.logPath);
    assert.deepEqual(args.slice(0, 2), ["ai:assistants", "retrieve"]);
    assertFlag(args, "--assistant-id", "assistant-1");
    assertFlag(args, "--format", "json");
  });

  it("updates valid assistant fields and preserves an intentionally empty greeting", () => {
    const fake = setupFakeTelnyx();
    const result = runAgent([
      "update-ai-assistant",
      "--assistant-id", "assistant-1",
      "--name", "Night Concierge",
      "--instructions", "Help callers after hours",
      "--greeting", "",
      "--version-name", "Night shift",
      "--promote-to-main", "false",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.stdout);
    assert.equal(output.assistant_id, "assistant-1");
    assert.equal(output.ai_assistant.greeting, "");
    assert.equal(output.ai_assistant.promote_to_main, false);

    const [args] = loggedArgs(fake.logPath);
    assert.deepEqual(args.slice(0, 2), ["ai:assistants", "update"]);
    assertFlag(args, "--assistant-id", "assistant-1");
    assertFlag(args, "--name", "Night Concierge");
    assertFlag(args, "--instructions", "Help callers after hours");
    assertFlag(args, "--greeting", "");
    assertFlag(args, "--version-name", "Night shift");
    assert.ok(args.includes("--promote-to-main=false"));
    assertFlag(args, "--format", "json");
  });

  it("clears all tags and shared tool IDs through explicit update-only flags", () => {
    const fake = setupFakeTelnyx({ captureStdin: true });
    const result = runAgent([
      "update-ai-assistant",
      "--id", "assistant-1",
      "--clear-tags",
      "--clear-tool-ids",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).ai_assistant.tags, []);
    assert.deepEqual(JSON.parse(result.stdout).ai_assistant.tool_ids, []);

    const [args] = loggedArgs(fake.logPath);
    assert.equal(args.includes("--tag"), false);
    assert.equal(args.includes("--tool-id"), false);
    assert.equal(args.includes("--clear-tags"), false);
    assert.equal(args.includes("--clear-tool-ids"), false);

    const [request] = loggedRequests(fake.requestLogPath);
    assert.deepEqual(request.body, { tags: [], tool_ids: [] });
  });

  it("does not forward omitted update fields while preserving an intentionally empty greeting", () => {
    const fake = setupFakeTelnyx();
    const result = runAgent([
      "update-ai-assistant",
      "--id", "assistant-1",
      "--greeting", "",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    const [request] = loggedRequests(fake.requestLogPath);
    assert.deepEqual(request.body, { greeting: "" });
  });

  it("keeps CSV validation and rejects clear flags on create or beside CSV values", () => {
    const invalidCases = [
      ["create-ai-assistant", "--name", "Concierge", "--instructions", "Help", "--tags", "", "--json"],
      ["update-ai-assistant", "--id", "assistant-1", "--tool-ids", " , ", "--json"],
      ["create-ai-assistant", "--name", "Concierge", "--instructions", "Help", "--clear-tags", "--json"],
      ["update-ai-assistant", "--id", "assistant-1", "--tags", "production", "--clear-tags", "--json"],
      ["update-ai-assistant", "--id", "assistant-1", "--clear-tool-ids", "false", "--json"],
    ];

    for (const args of invalidCases) {
      const fake = setupFakeTelnyx();
      const result = runAgent(args, fake.env);
      assert.notEqual(result.status, 0, `expected ${args.join(" ")} to fail`);
      assert.ok(JSON.parse(result.stdout).error);
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }
  });

  it("rejects bare array flags on create and update instead of silently omitting them", () => {
    const invalidCases = [
      ["create-ai-assistant", "--name", "Concierge", "--instructions", "Help", "--tags", "--json"],
      ["update-ai-assistant", "--id", "assistant-1", "--tool-ids", "--json"],
    ];

    for (const args of invalidCases) {
      const fake = setupFakeTelnyx();
      const result = runAgent(args, fake.env);
      assert.notEqual(result.status, 0, `expected ${args.join(" ")} to fail`);
      assert.match(JSON.parse(result.stdout).error, /--(?:tags|tool-ids) must contain at least one value/);
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }
  });

  it("requires explicit confirmation before deleting and never forwards --confirm", () => {
    const fake = setupFakeTelnyx();
    const rejected = runAgent(["delete-ai-assistant", "--id", "assistant-1", "--json"], fake.env);
    assert.notEqual(rejected.status, 0);
    assert.match(JSON.parse(rejected.stdout).error, /--confirm is required/);
    assert.deepEqual(loggedArgs(fake.logPath), []);

    const accepted = runAgent([
      "delete-ai-assistant",
      "--id", "assistant-1",
      "--confirm",
      "--json",
    ], fake.env);
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.deepEqual(JSON.parse(accepted.stdout), { assistant_id: "assistant-1", deleted: true });

    const [args] = loggedArgs(fake.logPath);
    assert.deepEqual(args.slice(0, 2), ["ai:assistants", "delete"]);
    assertFlag(args, "--assistant-id", "assistant-1");
    assert.ok(!args.includes("--confirm"));
    assertFlag(args, "--format", "json");
  });

  it("validates required IDs, create fields, update fields, and structured options locally", () => {
    const invalidCases = [
      ["create-ai-assistant", "--instructions", "Help", "--json"],
      ["create-ai-assistant", "--name", "Concierge", "--json"],
      ["get-ai-assistant", "--json"],
      ["update-ai-assistant", "--id", "assistant-1", "--json"],
      ["create-ai-assistant", "--name", "Concierge", "--instructions", "Help", "--dynamic-variables", "[]", "--json"],
      ["create-ai-assistant", "--name", "Concierge", "--instructions", "Help", "--dynamic-variables-webhook-timeout-ms", "10001", "--json"],
    ];

    for (const args of invalidCases) {
      const fake = setupFakeTelnyx();
      const result = runAgent(args, fake.env);
      assert.notEqual(result.status, 0, `expected ${args.join(" ")} to fail`);
      assert.ok(JSON.parse(result.stdout).error);
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }
  });

  it("executes assistant chat with conversation context", () => {
    const fake = setupFakeTelnyx();
    const result = runAgent([
      "chat-ai-assistant",
      "--id", "assistant-1",
      "--conversation-id", "conversation-1",
      "--content", "Hello assistant",
      "--name", "Ada",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      assistant_id: "assistant-1",
      conversation_id: "conversation-1",
      content: "Assistant reply",
      chat: { content: "Assistant reply" },
    });
    const [args] = loggedArgs(fake.logPath);
    assert.deepEqual(args.slice(0, 2), ["ai:assistants", "chat"]);
    assertFlag(args, "--assistant-id", "assistant-1");
    assertFlag(args, "--conversation-id", "conversation-1");
    assertFlag(args, "--content", "Hello assistant");
    assertFlag(args, "--name", "Ada");
    assert.ok(!args.includes("--stream=true"), "--stream must not be forwarded (SSE is unsupported)");
    assertFlag(args, "--format", "json");
  });

  it("sends assistant SMS with optional text, metadata, and conversation control", () => {
    const fake = setupFakeTelnyx();
    const metadata = '{"customer_id":"customer-1"}';
    const result = runAgent([
      "send-ai-assistant-sms",
      "--assistant-id", "assistant-1",
      "--from", "+13125550100",
      "--to", "+13125550101",
      "--text", "",
      "--conversation-metadata", metadata,
      "--should-create-conversation", "false",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      assistant_id: "assistant-1",
      conversation_id: "conversation-sms",
      sms: { conversation_id: "conversation-sms" },
    });
    const [args] = loggedArgs(fake.logPath);
    assert.deepEqual(args.slice(0, 2), ["ai:assistants", "send-sms"]);
    assertFlag(args, "--assistant-id", "assistant-1");
    assertFlag(args, "--from", "+13125550100");
    assertFlag(args, "--to", "+13125550101");
    assertFlag(args, "--text", "");
    assertFlag(args, "--conversation-metadata", metadata);
    assert.ok(args.includes("--should-create-conversation=false"));
  });

  it("starts an assistant WhatsApp conversation with exact generated arguments", () => {
    const fake = setupFakeTelnyx({ version: "0.33.0" });
    const metadata = '{"customer_id":"customer-1"}';
    const result = runAgent([
      "send-ai-assistant-whatsapp",
      "--id", "assistant-1",
      "--content", "Send the login verification code 482913 to the customer.",
      "--from", "+131****0100",
      "--to", "+131****0101",
      "--conversation-metadata", metadata,
      "--idempotency-key", "whatsapp-1",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      assistant_id: "assistant-1",
      conversation_id: "conversation-whatsapp",
      whatsapp: { conversation_id: "conversation-whatsapp", status: "started" },
    });
    assert.deepEqual(loggedArgs(fake.logPath), [[
      "ai:assistants", "whatsapp",
      "--assistant-id", "assistant-1",
      "--content", "Send the login verification code 482913 to the customer.",
      "--from", "+131****0100",
      "--to", "+131****0101",
      "--conversation-metadata", metadata,
      "--idempotency-key", "whatsapp-1",
      "--format", "json",
    ]]);
  });

  it("requires Go CLI v0.33 before dispatching assistant WhatsApp", () => {
    const fake = setupFakeTelnyx({ version: "0.32.0" });
    const result = runAgent([
      "send-ai-assistant-whatsapp",
      "--id", "assistant-1",
      "--content", "Send a login code",
      "--from", "+131****0100",
      "--to", "+131****0101",
      "--json",
    ], fake.env);

    assert.equal(result.status, 1);
    assert.match(JSON.parse(result.stdout).error, /requires >= 0\.33\.0/);
    assert.deepEqual(loggedArgs(fake.logPath), []);
  });

  it("triggers and retrieves assistant test runs through the generated run resource", () => {
    const triggeredFake = setupFakeTelnyx();
    const triggered = runAgent([
      "trigger-ai-assistant-test-run",
      "--test-id", "test-1",
      "--destination-version-id", "version-1",
      "--json",
    ], triggeredFake.env);
    assert.equal(triggered.status, 0, triggered.stderr);
    assert.deepEqual(JSON.parse(triggered.stdout), {
      test_id: "test-1",
      run_id: "run-triggered",
      test_run: { test_id: "test-1", run_id: "run-triggered", status: "pending" },
    });
    const [triggerArgs] = loggedArgs(triggeredFake.logPath);
    assert.deepEqual(triggerArgs.slice(0, 2), ["ai:assistants:tests:runs", "trigger"]);
    assertFlag(triggerArgs, "--test-id", "test-1");
    assertFlag(triggerArgs, "--destination-version-id", "version-1");

    const retrievedFake = setupFakeTelnyx();
    const retrieved = runAgent([
      "get-ai-assistant-test-run",
      "--test-id", "test-1",
      "--run-id", "run-1",
      "--json",
    ], retrievedFake.env);
    assert.equal(retrieved.status, 0, retrieved.stderr);
    assert.deepEqual(JSON.parse(retrieved.stdout), {
      test_id: "test-1",
      run_id: "run-1",
      test_run: { test_id: "test-1", run_id: "run-1", status: "passed" },
    });
    const [retrieveArgs] = loggedArgs(retrievedFake.logPath);
    assert.deepEqual(retrieveArgs.slice(0, 2), ["ai:assistants:tests:runs", "retrieve"]);
    assertFlag(retrieveArgs, "--test-id", "test-1");
    assertFlag(retrieveArgs, "--run-id", "run-1");
  });

  it("lists test runs as one raw envelope and applies filters, pagination, and max-items", () => {
    const fake = setupFakeTelnyx();
    const result = runAgent([
      "list-ai-assistant-test-runs",
      "--test-id", "test-1",
      "--status", "passed",
      "--page-number", "2",
      "--page-size", "20",
      "--max-items", "1",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      test_id: "test-1",
      count: 1,
      test_runs: [{ test_id: "test-1", run_id: "run-1", status: "passed" }],
      meta: { total_results: 2 },
    });
    const [args] = loggedArgs(fake.logPath);
    assert.deepEqual(args.slice(0, 2), ["ai:assistants:tests:runs", "list"]);
    assertFlag(args, "--test-id", "test-1");
    assertFlag(args, "--status", "passed");
    assertFlag(args, "--page-number", "2");
    assertFlag(args, "--page-size", "20");
    assertFlag(args, "--max-items", "1");
    assert.deepEqual(args.slice(-2), ["--format", "raw"]);
  });

  it("creates, retrieves, updates, lists, deletes, and groups assistant evaluation definitions", () => {
    const rubric = '[{"name":"Accuracy","criteria":"Resolve the request"},{"name":"Empathy","criteria":"Acknowledge concern"}]';
    const createdFake = setupFakeTelnyx();
    const created = runAgent([
      "create-ai-assistant-test", "--destination", "https://example.com/chat", "--instructions", "Resolve support issues",
      "--name", "Support eval", "--rubric", rubric, "--description", "Release gate", "--max-duration-seconds", "90",
      "--telnyx-conversation-channel", "web_chat", "--test-suite", "regression", "--idempotency-key", "eval-1", "--json",
    ], createdFake.env);
    assert.equal(created.status, 0, created.stderr);
    assert.deepEqual(JSON.parse(created.stdout), {
      test_id: "test-created",
      test: {
        id: "test-created", destination: "https://example.com/chat", instructions: "Resolve support issues", name: "Support eval",
        rubric: [{ name: "Accuracy", criteria: "Resolve the request" }, { name: "Empathy", criteria: "Acknowledge concern" }], test_suite: "regression",
      },
    });
    const [createArgs] = loggedArgs(createdFake.logPath);
    assert.deepEqual(createArgs.slice(0, 2), ["ai:assistants:tests", "create"]);
    assertFlag(createArgs, "--destination", "https://example.com/chat");
    assertFlagValues(createArgs, "--rubric", ['{"name":"Accuracy","criteria":"Resolve the request"}', '{"name":"Empathy","criteria":"Acknowledge concern"}']);
    assertFlag(createArgs, "--telnyx-conversation-channel", "web_chat");
    assertFlag(createArgs, "--format", "json");

    const retrievedFake = setupFakeTelnyx();
    const retrieved = runAgent(["get-ai-assistant-test", "--test-id", "test-1", "--json"], retrievedFake.env);
    assert.equal(retrieved.status, 0, retrieved.stderr);
    assert.equal(JSON.parse(retrieved.stdout).test_id, "test-1");
    assert.deepEqual(loggedArgs(retrievedFake.logPath)[0].slice(0, 2), ["ai:assistants:tests", "retrieve"]);

    const updatedFake = setupFakeTelnyx();
    const updated = runAgent(["update-ai-assistant-test", "--test-id", "test-1", "--name", "Updated eval", "--json"], updatedFake.env);
    assert.equal(updated.status, 0, updated.stderr);
    assert.equal(JSON.parse(updated.stdout).test.name, "Updated eval");
    assert.deepEqual(loggedArgs(updatedFake.logPath)[0].slice(0, 2), ["ai:assistants:tests", "update"]);

    const listedFake = setupFakeTelnyx();
    const listed = runAgent(["list-ai-assistant-tests", "--destination", "https://example.com/chat", "--page-number", "2", "--page-size", "20", "--test-suite", "regression", "--max-items", "1", "--json"], listedFake.env);
    assert.equal(listed.status, 0, listed.stderr);
    assert.deepEqual(JSON.parse(listed.stdout), { count: 1, tests: [{ id: "test-1", name: "Support eval", test_suite: "regression" }], meta: { total_results: 2 } });
    const listArgs = loggedArgs(listedFake.logPath)[0];
    assert.deepEqual(listArgs.slice(0, 2), ["ai:assistants:tests", "list"]);
    assertFlag(listArgs, "--destination", "https://example.com/chat");
    assertFlag(listArgs, "--test-suite", "regression");
    assertFlag(listArgs, "--max-items", "1");
    assert.deepEqual(listArgs.slice(-2), ["--format", "raw"]);

    const suitesFake = setupFakeTelnyx();
    const suites = runAgent(["list-ai-assistant-test-suites", "--json"], suitesFake.env);
    assert.equal(suites.status, 0, suites.stderr);
    assert.deepEqual(JSON.parse(suites.stdout), { count: 2, test_suites: ["regression", "smoke"] });
    assert.deepEqual(loggedArgs(suitesFake.logPath)[0], ["ai:assistants:tests:test-suites", "list", "--format", "raw"]);

    const deletedFake = setupFakeTelnyx();
    const rejected = runAgent(["delete-ai-assistant-test", "--test-id", "test-1", "--json"], deletedFake.env);
    assert.notEqual(rejected.status, 0);
    assert.deepEqual(loggedArgs(deletedFake.logPath), []);
    const deleted = runAgent(["delete-ai-assistant-test", "--test-id", "test-1", "--confirm", "--json"], deletedFake.env);
    assert.equal(deleted.status, 0, deleted.stderr);
    assert.deepEqual(JSON.parse(deleted.stdout), { test_id: "test-1", deleted: true });
    assert.ok(!loggedArgs(deletedFake.logPath)[0].includes("--confirm"));
  });

  it("retrieves, lists, updates, deletes, and promotes saved assistant versions", () => {
    const getFake = setupFakeTelnyx();
    const got = runAgent(["get-ai-assistant-version", "--id", "assistant-1", "--version-id", "version-1", "--include-mcp-servers", "true", "--json"], getFake.env);
    assert.equal(got.status, 0, got.stderr);
    assert.deepEqual(JSON.parse(got.stdout), { assistant_id: "assistant-1", version_id: "version-1", version: { id: "assistant-1", version_id: "version-1", name: "Version one" } });
    const getArgs = loggedArgs(getFake.logPath)[0];
    assert.deepEqual(getArgs.slice(0, 2), ["ai:assistants:versions", "retrieve"]);
    assert.ok(getArgs.includes("--include-mcp-servers=true"));

    const listFake = setupFakeTelnyx();
    const listed = runAgent(["list-ai-assistant-versions", "--id", "assistant-1", "--json"], listFake.env);
    assert.equal(listed.status, 0, listed.stderr);
    assert.deepEqual(JSON.parse(listed.stdout), { assistant_id: "assistant-1", count: 2, versions: [{ id: "version-1", name: "Version one" }, { id: "version-2", name: "Version two" }] });
    assert.deepEqual(loggedArgs(listFake.logPath)[0].slice(-2), ["--format", "raw"]);

    const updateFake = setupFakeTelnyx();
    const updated = runAgent(["update-ai-assistant-version", "--id", "assistant-1", "--version-id", "version-1", "--name", "Version one updated", "--json"], updateFake.env);
    assert.equal(updated.status, 0, updated.stderr);
    assert.equal(JSON.parse(updated.stdout).version.name, "Version one updated");
    assert.deepEqual(loggedArgs(updateFake.logPath)[0].slice(0, 2), ["ai:assistants:versions", "update"]);

    const deleteFake = setupFakeTelnyx();
    const rejected = runAgent(["delete-ai-assistant-version", "--id", "assistant-1", "--version-id", "version-1", "--json"], deleteFake.env);
    assert.notEqual(rejected.status, 0);
    assert.deepEqual(loggedArgs(deleteFake.logPath), []);
    const deleted = runAgent(["delete-ai-assistant-version", "--id", "assistant-1", "--version-id", "version-1", "--confirm", "--json"], deleteFake.env);
    assert.equal(deleted.status, 0, deleted.stderr);
    assert.deepEqual(JSON.parse(deleted.stdout), { assistant_id: "assistant-1", version_id: "version-1", deleted: true });
    assert.ok(!loggedArgs(deleteFake.logPath)[0].includes("--confirm"));

    const promoteFake = setupFakeTelnyx();
    const rejectedPromotion = runAgent(["promote-ai-assistant-version", "--id", "assistant-1", "--version-id", "version-1", "--json"], promoteFake.env);
    assert.notEqual(rejectedPromotion.status, 0);
    assert.match(JSON.parse(rejectedPromotion.stdout).error, /--confirm is required/);
    assert.deepEqual(loggedArgs(promoteFake.logPath), []);

    const promoted = runAgent(["promote-ai-assistant-version", "--id", "assistant-1", "--version-id", "version-1", "--confirm", "--json"], promoteFake.env);
    assert.equal(promoted.status, 0, promoted.stderr);
    assert.equal(JSON.parse(promoted.stdout).version.status, "main");
    assert.deepEqual(loggedArgs(promoteFake.logPath)[0].slice(0, 2), ["ai:assistants:versions", "promote"]);
    assert.ok(!loggedArgs(promoteFake.logPath)[0].includes("--confirm"));
  });

  it("tests an assistant webhook tool with JSON arguments and dynamic variables", () => {
    const fake = setupFakeTelnyx();
    const argumentsJson = '{"ticket_id":"ticket-1"}';
    const dynamicVariables = '{"customer_name":"Ada"}';
    const result = runAgent([
      "test-ai-assistant-tool",
      "--id", "assistant-1",
      "--tool-id", "tool-1",
      "--arguments", argumentsJson,
      "--dynamic-variables", dynamicVariables,
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      assistant_id: "assistant-1",
      tool_id: "tool-1",
      tool_test: { success: true, status_code: 200, response: "ok" },
    });
    const [args] = loggedArgs(fake.logPath);
    assert.deepEqual(args.slice(0, 2), ["ai:assistants:tools", "test"]);
    assertFlag(args, "--assistant-id", "assistant-1");
    assertFlag(args, "--tool-id", "tool-1");
    assertFlag(args, "--arguments", argumentsJson);
    assertFlag(args, "--dynamic-variables", dynamicVariables);
  });

  it("validates execution IDs, JSON objects, booleans, and pagination before dispatch", () => {
    const invalidCases = [
      ["chat-ai-assistant", "--id", "assistant-1", "--conversation-id", "conversation-1", "--json"],
      ["send-ai-assistant-sms", "--id", "assistant-1", "--from", "+131****0100", "--json"],
      ["send-ai-assistant-sms", "--id", "assistant-1", "--from", "+131****0100", "--to", "+131****0101", "--conversation-metadata", "[]", "--json"],
      ["send-ai-assistant-whatsapp", "--id", "assistant-1", "--content", "Hello", "--from", "+131****0100", "--conversation-metadata", "[]", "--json"],
      ["send-ai-assistant-whatsapp", "--id", "assistant-1", "--content", "Hello", "--from", "+131****0100", "--to", "+131****0101", "--idempotency-key", "", "--json"],
      ["trigger-ai-assistant-test-run", "--json"],
      ["get-ai-assistant-test-run", "--test-id", "test-1", "--json"],
      ["list-ai-assistant-test-runs", "--test-id", "test-1", "--page-size", "0", "--json"],
      ["list-ai-assistant-test-runs", "--test-id", "test-1", "--max-items", "-2", "--json"],
      ["list-ai-assistant-tests", "--page-size", "--json"],
      ["list-ai-assistant-tests", "--max-items", "--json"],
      ["create-ai-assistant-test", "--destination", "https://example.com/chat", "--instructions", "Evaluate", "--name", "Eval", "--rubric", "[]", "--json"],
      ["update-ai-assistant-test", "--test-id", "test-1", "--json"],
      ["list-ai-assistant-tests", "--telnyx-conversation-channel", "email", "--json"],
      ["test-ai-assistant-tool", "--id", "assistant-1", "--tool-id", "tool-1", "--arguments", "[]", "--json"],
    ];

    for (const args of invalidCases) {
      const fake = setupFakeTelnyx();
      const result = runAgent(args, fake.env);
      assert.notEqual(result.status, 0, `expected ${args.join(" ")} to fail`);
      assert.ok(JSON.parse(result.stdout).error);
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }
  });

  it("advertises every lifecycle and execution command in help and capabilities", () => {
    const commands = [
      "list-ai-assistants",
      "create-ai-assistant",
      "get-ai-assistant",
      "update-ai-assistant",
      "delete-ai-assistant",
      "create-ai-assistant-test",
      "get-ai-assistant-test",
      "update-ai-assistant-test",
      "list-ai-assistant-tests",
      "delete-ai-assistant-test",
      "list-ai-assistant-test-suites",
      "get-ai-assistant-version",
      "list-ai-assistant-versions",
      "update-ai-assistant-version",
      "delete-ai-assistant-version",
      "promote-ai-assistant-version",
      "enhance-ai-assistant-instructions",
      "chat-ai-assistant",
      "send-ai-assistant-sms",
      "send-ai-assistant-whatsapp",
      "trigger-ai-assistant-test-run",
      "get-ai-assistant-test-run",
      "list-ai-assistant-test-runs",
      "add-ai-assistant-tool",
      "remove-ai-assistant-tool",
      "test-ai-assistant-tool",
    ];
    const help = runAgent(["help"]);
    assert.equal(help.status, 0, help.stderr);
    const capabilitiesResult = runAgent(["capabilities", "--json"]);
    assert.equal(capabilitiesResult.status, 0, capabilitiesResult.stderr);
    const capabilities = JSON.parse(capabilitiesResult.stdout);

    for (const command of commands) {
      assert.match(help.stdout, new RegExp(command));
      assert.ok(
        capabilities.composite_commands.some(
          (entry: { name: string }) => entry.name === `telnyx-agent ${command}`,
        ),
        `capabilities should advertise ${command}`,
      );
    }
    assert.match(help.stdout, /--confirm\s+Explicitly confirm deletion/);
    assert.match(help.stdout, /--clear-tags\s+Clear all assistant tags/);
    assert.match(help.stdout, /--clear-tool-ids\s+Clear all shared AI tool IDs/);
    assert.match(help.stdout, /--a2a-agent <json> Repeatable A2A delegation-agent JSON object/);
    assert.match(help.stdout, /--fallback-destination <destination> Transfer destination for abnormal voice-assistant ends/);
    assert.match(help.stdout, /--clear-a2a-agents Clear all A2A delegation agents/);
    assert.match(help.stdout, /--insight-model <model> Insight model: zai-org\/GLM-5\.3-Flash\|meta-llama\/Llama-3\.3-70B-Instruct/);
    assert.match(help.stdout, /--pii-redaction <mode> Stored-conversation PII redaction: disabled\|redact/);
    assert.match(help.stdout, /redact assistants cannot be used for SMS\/WhatsApp/);

    const assistantsCapability = capabilities.api_capabilities["🤖 AI"].find(
      (capability: { name: string }) => capability.name === "Assistants",
    );
    assert.match(assistantsCapability.description, /A2A delegation agents.*v0\.32/);
    assert.match(assistantsCapability.description, /WhatsApp conversations.*v0\.33/);
    assert.match(assistantsCapability.description, /PII redaction.*v0\.34/);
    assert.match(assistantsCapability.description, /redacted assistants cannot be used for SMS\/WhatsApp/);
    const actions = assistantsCapability.actions;
    assert.deepEqual(actions, [
      "list_ai_assistants",
      "create_ai_assistant",
      "get_ai_assistant",
      "update_ai_assistant",
      "delete_ai_assistant",
      "configure_ai_assistant_a2a_agents",
      "set_ai_assistant_fallback_destination",
      "set_ai_assistant_insight_model",
      "set_ai_assistant_pii_redaction",
      "create_ai_assistant_test",
      "get_ai_assistant_test",
      "update_ai_assistant_test",
      "list_ai_assistant_tests",
      "delete_ai_assistant_test",
      "list_ai_assistant_test_suites",
      "get_ai_assistant_version",
      "list_ai_assistant_versions",
      "update_ai_assistant_version",
      "delete_ai_assistant_version",
      "promote_ai_assistant_version",
      "enhance_ai_assistant_instructions",
      "chat_ai_assistant",
      "send_ai_assistant_sms",
      "send_ai_assistant_whatsapp",
      "trigger_ai_assistant_test_run",
      "get_ai_assistant_test_run",
      "list_ai_assistant_test_runs",
      "add_ai_assistant_tool",
      "remove_ai_assistant_tool",
      "test_ai_assistant_tool",
      "create_ai_assistant_scheduled_event",
      "get_ai_assistant_scheduled_event",
      "list_ai_assistant_scheduled_events",
      "cancel_ai_assistant_scheduled_event",
    ]);
  });
});
