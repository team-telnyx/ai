/**
 * Mock-binary coverage for the Telnyx Go CLI v0.39 AI Sandbox lifecycle.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const cliRoot = join(__dirname, "..");
const cliBin = join(cliRoot, "bin", "telnyx-agent.ts");

function setupFakeTelnyx(version = "0.39.0"): { logPath: string; env: NodeJS.ProcessEnv } {
  const tempDir = mkdtempSync(join(tmpdir(), "telnyx-agent-ai-sandboxes-"));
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
const resource = args[0];
const action = args[1];
if (resource === "ai:sandboxes:files" && action === "create") {
  console.log(JSON.stringify({ data: { path: flag("--path"), size: 12 } }));
} else if (resource === "ai:sandboxes:files" && action === "list") {
  if (args.includes("--list=true")) {
    console.log(JSON.stringify({ data: [{ path: "/app/config.json", type: "file" }, { path: "/app/cache", type: "directory" }], meta: { page_number: 1, page_size: 100 } }));
  } else if (process.env.TELNYX_FAKE_LARGE_DOWNLOAD) {
    process.stdout.write(Buffer.alloc(11 * 1024 * 1024, 65));
  } else {
    process.stdout.write(Buffer.from([0, 255, 65]));
  }
} else if (resource === "ai:sandboxes:files" && action === "delete-all") {
  console.log(JSON.stringify({}));
} else if (resource === "ai:sandboxes:execs:stdin" && action === "close") {
  console.log(JSON.stringify({ data: { closed: true } }));
} else if (resource === "ai:sandboxes:stdin" && action === "close") {
  console.log(JSON.stringify({ data: { closed: true } }));
} else if (resource === "ai:sandboxes" && action === "list") {
  console.log(JSON.stringify({ data: [{ id: "sb_list", name: "trainer", state: "running" }, { id: "sb_other", name: "trainer", state: "queued" }], meta: { page_number: 2, page_size: 25 } }));
} else if (resource === "ai:sandboxes:execs" && action === "list") {
  console.log(JSON.stringify({ data: [{ id: "exec_list", status: "running" }], meta: { page_number: 1, page_size: 20 } }));
} else if (resource === "ai:sandboxes" && action === "retrieve-logs") {
  console.log(JSON.stringify({ data: [{ stream: "stdout", text: "ready" }], meta: { next_page_after: "cursor-2" } }));
} else if (resource === "ai:sandboxes" && action === "retrieve-metrics") {
  console.log(JSON.stringify({ data: { cpu: { latest: 0.4 }, memory: { latest: 1024 } } }));
} else if (resource === "ai:sandboxes") {
  console.log(JSON.stringify({ data: { id: flag("--sandbox-id") || "sb_created", state: action === "terminate" ? "terminating" : "running", ready: true } }));
} else if (resource === "ai:sandboxes:execs") {
  console.log(JSON.stringify({ data: { id: flag("--exec-id") || "exec_created", status: action === "kill" ? "running" : "exited", exit_code: 0 } }));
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
    maxBuffer: 80 * 1024 * 1024,
  });
  return { stdout: result.stdout ?? "", stderr: result.stderr ?? "", status: result.status ?? 1 };
}

function loggedArgs(logPath: string): string[][] {
  if (!existsSync(logPath)) return [];
  const contents = readFileSync(logPath, "utf8");
  assert.ok(contents.endsWith("\n"), "fake binary JSONL must terminate with one real newline");
  assert.ok(!contents.endsWith("\n\n"), "fake binary JSONL must not append a blank record");
  assert.equal(contents.includes("\\n"), false, "fake binary must not write a literal backslash-n");
  return contents.trimEnd().split("\n").map((line) => JSON.parse(line));
}

describe("AI Sandbox lifecycle", () => {
  it("maps v0.39 create controls exactly and returns a structured sandbox envelope", () => {
    const fake = setupFakeTelnyx();
    const result = runAgent([
      "create-ai-sandbox",
      "--gpu.type", "B300",
      "--gpu.count", "8",
      "--image.ref", "ghcr.io/acme/trainer:1.4",
      "--name", "trainer",
      "--command", '["python","train.py"]',
      "--env", '{"MODEL":"example"}',
      "--tags", '{"project":"demo"}',
      "--timeout", "null",
      "--idle-timeout", "60",
      "--queue-timeout", "120",
      "--workdir", "/workspace",
      "--log-bucket", "sandbox-logs",
      "--block-network",
      "--idempotency-key", "create-1",
      "--json",
    ], fake.env);

    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "", "documented flags must not warn");
    assert.deepEqual(JSON.parse(result.stdout), {
      sandbox_id: "sb_created",
      sandbox: { id: "sb_created", state: "running", ready: true },
    });
    assert.deepEqual(loggedArgs(fake.logPath), [[
      "ai:sandboxes", "create",
      "--gpu.type", "B300", "--gpu.count", "8", "--image.ref", "ghcr.io/acme/trainer:1.4",
      "--name", "trainer", "--command", '["python","train.py"]', "--env", '{"MODEL":"example"}',
      "--tags", '{"project":"demo"}', "--timeout", "null", "--idle-timeout", "60",
      "--queue-timeout", "120", "--workdir", "/workspace", "--log-bucket", "sandbox-logs",
      "--block-network=true", "--idempotency-key", "create-1", "--format", "json",
    ]]);
  });

  it("maps lifecycle reads, pagination, metrics, and exec controls to exact generated resources", () => {
    const fake = setupFakeTelnyx();
    const commands: Array<[string[], (output: any) => void]> = [
      [["list-ai-sandboxes", "--name", "trainer", "--state", "queued", "--state", "running", "--tag", '{"project":"demo"}', "--page-number", "2", "--page-size", "25", "--max-items", "1", "--json"], (output) => assert.deepEqual(output.sandboxes.map((sandbox: { id: string }) => sandbox.id), ["sb_list"])],
      [["get-ai-sandbox", "--sandbox-id", "sb_1", "--json"], (output) => assert.equal(output.sandbox_id, "sb_1")],
      [["wait-ai-sandbox", "--sandbox-id", "sb_1", "--timeout", "10", "--json"], (output) => assert.equal(output.sandbox.state, "running")],
      [["get-ai-sandbox-logs", "--sandbox-id", "sb_1", "--page-after", "cursor-1", "--page-size", "100", "--stream", "stdout", "--json"], (output) => assert.equal(output.meta.next_page_after, "cursor-2")],
      [["get-ai-sandbox-metrics", "--sandbox-id", "sb_1", "--from", "2026-12-01T00:00:00Z", "--to", "2026-12-01T01:00:00+00:00", "--json"], (output) => assert.equal(output.metrics.cpu.latest, 0.4)],
      [["run-ai-sandbox-exec", "--sandbox-id", "sb_1", "--command", '["python","check.py"]', "--env", '{"CHECK":"1"}', "--timeout", "30", "--workdir", "/workspace", "--idempotency-key", "exec-1", "--json"], (output) => assert.equal(output.exec_id, "exec_created")],
      [["get-ai-sandbox-exec", "--sandbox-id", "sb_1", "--exec-id", "exec_1", "--wait", "10", "--json"], (output) => assert.equal(output.exec_id, "exec_1")],
      [["list-ai-sandbox-execs", "--sandbox-id", "sb_1", "--status", "running,exited", "--page-number", "1", "--page-size", "20", "--max-items", "-1", "--json"], (output) => assert.equal(output.execs[0].id, "exec_list")],
    ];
    for (const [args, verify] of commands) {
      const result = runAgent(args, fake.env);
      assert.equal(result.status, 0, `${args[0]}: ${result.stderr}`);
      verify(JSON.parse(result.stdout));
    }
    assert.deepEqual(loggedArgs(fake.logPath), [
      ["ai:sandboxes", "list", "--name", "trainer", "--page-number", "2", "--page-size", "25", "--state", "queued", "--state", "running", "--tag", '{"project":"demo"}', "--format", "raw"],
      ["ai:sandboxes", "retrieve", "--sandbox-id", "sb_1", "--format", "json"],
      ["ai:sandboxes", "retrieve-wait", "--sandbox-id", "sb_1", "--timeout", "10", "--format", "json"],
      ["ai:sandboxes", "retrieve-logs", "--sandbox-id", "sb_1", "--page-after", "cursor-1", "--page-size", "100", "--stream", "stdout", "--format", "json"],
      ["ai:sandboxes", "retrieve-metrics", "--sandbox-id", "sb_1", "--from", "2026-12-01T00:00:00Z", "--to", "2026-12-01T01:00:00+00:00", "--format", "json"],
      ["ai:sandboxes:execs", "create", "--sandbox-id", "sb_1", "--command", '["python","check.py"]', "--env", '{"CHECK":"1"}', "--timeout", "30", "--workdir", "/workspace", "--idempotency-key", "exec-1", "--format", "json"],
      ["ai:sandboxes:execs", "retrieve", "--sandbox-id", "sb_1", "--exec-id", "exec_1", "--wait", "10", "--format", "json"],
      ["ai:sandboxes:execs", "list", "--sandbox-id", "sb_1", "--page-number", "1", "--page-size", "20", "--status", "running", "--status", "exited", "--format", "raw"],
    ]);
  });

  it("maps file I/O and stdin EOF completion to exact generated resources", () => {
    const fake = setupFakeTelnyx();
    const create = runAgent([
      "create-ai-sandbox-file", "--sandbox-id", "sb_1", "--path", "/app/config.json", "--body", "./config.json",
      "--directory", "false", "--idempotency-key", "file-create-1", "--json",
    ], fake.env);
    const listDirectory = runAgent([
      "list-ai-sandbox-files", "--sandbox-id", "sb_1", "--path", "/app", "--list", "--page-number", "1",
      "--page-size", "100", "--max-items", "1", "--json",
    ], fake.env);
    const download = runAgent(["list-ai-sandbox-files", "--sandbox-id", "sb_1", "--path", "/app/blob.bin", "--json"], fake.env);
    const deleteAll = runAgent([
      "delete-all-ai-sandbox-files", "--sandbox-id", "sb_1", "--path", "/app/cache", "--recursive", "--idempotency-key", "file-delete-1", "--confirm", "--json",
    ], fake.env);
    const closeExec = runAgent([
      "close-ai-sandbox-exec-stdin", "--sandbox-id", "sb_1", "--exec-id", "exec_1", "--idempotency-key", "exec-eof-1", "--json",
    ], fake.env);
    const closeSandbox = runAgent([
      "close-ai-sandbox-stdin", "--sandbox-id", "sb_1", "--idempotency-key", "sandbox-eof-1", "--json",
    ], fake.env);

    for (const result of [create, listDirectory, download, deleteAll, closeExec, closeSandbox]) {
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stderr, "", "documented file/stdin flags must not warn");
    }
    assert.deepEqual(JSON.parse(create.stdout), { sandbox_id: "sb_1", path: "/app/config.json", file: { path: "/app/config.json", size: 12 } });
    assert.deepEqual(JSON.parse(listDirectory.stdout).files, [{ path: "/app/config.json", type: "file" }]);
    assert.equal(JSON.parse(download.stdout).content_base64, "AP9B");
    assert.deepEqual(JSON.parse(deleteAll.stdout), { sandbox_id: "sb_1", path: "/app/cache", deleted: true });
    assert.deepEqual(JSON.parse(closeExec.stdout), { sandbox_id: "sb_1", exec_id: "exec_1", stdin: { closed: true } });
    assert.deepEqual(JSON.parse(closeSandbox.stdout), { sandbox_id: "sb_1", stdin: { closed: true } });
    assert.deepEqual(loggedArgs(fake.logPath), [
      ["ai:sandboxes:files", "create", "--sandbox-id", "sb_1", "--path", "/app/config.json", "--body", "./config.json", "--directory=false", "--idempotency-key", "file-create-1", "--format", "json"],
      ["ai:sandboxes:files", "list", "--sandbox-id", "sb_1", "--path", "/app", "--list=true", "--page-number", "1", "--page-size", "100", "--format", "raw"],
      ["ai:sandboxes:files", "list", "--sandbox-id", "sb_1", "--path", "/app/blob.bin", "--format", "raw"],
      ["ai:sandboxes:files", "delete-all", "--sandbox-id", "sb_1", "--path", "/app/cache", "--recursive=true", "--idempotency-key", "file-delete-1", "--format", "json"],
      ["ai:sandboxes:execs:stdin", "close", "--sandbox-id", "sb_1", "--exec-id", "exec_1", "--idempotency-key", "exec-eof-1", "--format", "json"],
      ["ai:sandboxes:stdin", "close", "--sandbox-id", "sb_1", "--idempotency-key", "sandbox-eof-1", "--format", "json"],
    ]);
  });

  it("preserves raw file downloads above the default 10 MiB process buffer", () => {
    const fake = setupFakeTelnyx();
    const result = runAgent(
      ["list-ai-sandbox-files", "--sandbox-id", "sb_1", "--path", "/app/large.bin", "--json"],
      { ...fake.env, TELNYX_FAKE_LARGE_DOWNLOAD: "1" },
    );
    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.stdout);
    assert.equal(Buffer.from(output.content_base64, "base64").byteLength, 11 * 1024 * 1024);
  });

  it("requires confirmation before terminating a sandbox or killing an exec and maps confirmed actions", () => {
    for (const args of [
      ["terminate-ai-sandbox", "--sandbox-id", "sb_1", "--json"],
      ["kill-ai-sandbox-exec", "--sandbox-id", "sb_1", "--exec-id", "exec_1", "--json"],
      ["delete-all-ai-sandbox-files", "--sandbox-id", "sb_1", "--path", "/app/cache", "--json"],
      ["terminate-ai-sandbox", "--sandbox-id", "sb_1", "--confirm", "true", "--json"],
    ]) {
      const fake = setupFakeTelnyx();
      const result = runAgent(args, fake.env);
      assert.notEqual(result.status, 0, args.join(" "));
      assert.match(JSON.parse(result.stdout).error, /--confirm is required/);
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }

    const fake = setupFakeTelnyx();
    const terminate = runAgent(["terminate-ai-sandbox", "--sandbox-id", "sb_1", "--idempotency-key", "stop-1", "--confirm", "--json"], fake.env);
    const kill = runAgent(["kill-ai-sandbox-exec", "--sandbox-id", "sb_1", "--exec-id", "exec_1", "--signal", "SIGTERM", "--idempotency-key", "kill-1", "--confirm", "--json"], fake.env);
    assert.equal(terminate.status, 0, terminate.stderr);
    assert.equal(kill.status, 0, kill.stderr);
    assert.equal(JSON.parse(terminate.stdout).sandbox_id, "sb_1");
    assert.equal(JSON.parse(kill.stdout).exec_id, "exec_1");
    assert.deepEqual(loggedArgs(fake.logPath), [
      ["ai:sandboxes", "terminate", "--sandbox-id", "sb_1", "--idempotency-key", "stop-1", "--format", "json"],
      ["ai:sandboxes:execs", "kill", "--sandbox-id", "sb_1", "--exec-id", "exec_1", "--signal", "SIGTERM", "--idempotency-key", "kill-1", "--format", "json"],
    ]);
  });

  it("rejects invalid sandbox input before dispatch", () => {
    const invalidCases = [
      ["create-ai-sandbox", "--gpu.type", "B300", "--gpu.count", "0", "--image.ref", "image", "--json"],
      ["create-ai-sandbox", "--gpu.type", "B300", "--gpu.count", "8", "--image.ref", "image", "--command", "not-json", "--json"],
      ["create-ai-sandbox", "--gpu.type", "B300", "--gpu.count", "8", "--image.ref", "image", "--block-network", "--cidr-allowlist", '["0.0.0.0/0"]', "--json"],
      ["run-ai-sandbox-exec", "--sandbox-id", "sb_1", "--command", "[]", "--json"],
      ["run-ai-sandbox-exec", "--sandbox-id", "sb_1", "--command", '["","x"]', "--json"],
      ["create-ai-sandbox", "--gpu.type", "B300", "--gpu.count", "8", "--image.ref", "image", "--cidr-allowlist", '[""]', "--json"],
      ["get-ai-sandbox-metrics", "--sandbox-id", "sb_1", "--from", "tomorrow", "--json"],
      ["get-ai-sandbox-logs", "--sandbox-id", "sb_1", "--page-size", "101", "--json"],
      ["create-ai-sandbox-file", "--sandbox-id", "sb_1", "--path", "relative.txt", "--body", "./input", "--json"],
      ["create-ai-sandbox-file", "--sandbox-id", "sb_1", "--path", "/app/file", "--json"],
      ["list-ai-sandbox-files", "--sandbox-id", "sb_1", "--path", "relative.txt", "--json"],
      ["close-ai-sandbox-exec-stdin", "--sandbox-id", "sb_1", "--json"],
      ["close-ai-sandbox-stdin", "--json"],
    ];
    for (const args of invalidCases) {
      const fake = setupFakeTelnyx();
      const result = runAgent(args, fake.env);
      assert.notEqual(result.status, 0, args.join(" "));
      assert.ok(JSON.parse(result.stdout).error);
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }
  });

  it("keeps empty arguments after the executable in a command argv", () => {
    const fake = setupFakeTelnyx();
    const command = '["python","-c","import sys; print(sys.argv[1:])",""]';
    const result = runAgent(["run-ai-sandbox-exec", "--sandbox-id", "sb_1", "--command", command, "--json"], fake.env);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(loggedArgs(fake.logPath), [
      ["ai:sandboxes:execs", "create", "--sandbox-id", "sb_1", "--command", command, "--format", "json"],
    ]);
  });

  it("requires Telnyx Go CLI v0.39 before any sandbox dispatch", () => {
    const fake = setupFakeTelnyx("0.38.9");
    const result = runAgent(["get-ai-sandbox", "--sandbox-id", "sb_1", "--json"], fake.env);
    assert.notEqual(result.status, 0);
    assert.match(JSON.parse(result.stdout).error, /0\.38\.9/);
    assert.match(JSON.parse(result.stdout).error, /requires >= 0\.39\.0/);
    assert.deepEqual(loggedArgs(fake.logPath), []);
  });

  it("registers sandbox commands, exact flags, capabilities, and the no-streaming boundary", () => {
    const help = runAgent(["help"]);
    assert.equal(help.status, 0, help.stderr);
    for (const command of [
      "create-ai-sandbox", "list-ai-sandboxes", "get-ai-sandbox", "wait-ai-sandbox", "get-ai-sandbox-logs",
      "get-ai-sandbox-metrics", "terminate-ai-sandbox", "create-ai-sandbox-file", "list-ai-sandbox-files",
      "delete-all-ai-sandbox-files", "run-ai-sandbox-exec", "get-ai-sandbox-exec", "list-ai-sandbox-execs",
      "kill-ai-sandbox-exec", "close-ai-sandbox-exec-stdin", "close-ai-sandbox-stdin",
    ]) assert.match(help.stdout, new RegExp(command));
    for (const flag of ["sandbox-id", "exec-id", "path", "body", "directory", "list", "recursive", "gpu.type", "gpu.count", "image.ref", "cidr-allowlist", "block-network", "page-after"]) {
      assert.match(help.stdout, new RegExp(`--${flag.replace(".", "\\.")}`));
    }
    assert.match(help.stdout, /snapshot.*no output streaming/i);

    const capabilitiesResult = runAgent(["capabilities", "--json"]);
    assert.equal(capabilitiesResult.status, 0, capabilitiesResult.stderr);
    const capabilities = JSON.parse(capabilitiesResult.stdout);
    const sandboxCapability = capabilities.api_capabilities["🤖 AI"].find((entry: { name: string }) => entry.name === "AI Sandboxes");
    assert.deepEqual(sandboxCapability.actions, [
      "create_ai_sandbox", "list_ai_sandboxes", "get_ai_sandbox", "wait_ai_sandbox", "get_ai_sandbox_logs",
      "get_ai_sandbox_metrics", "terminate_ai_sandbox", "create_ai_sandbox_file", "list_ai_sandbox_files",
      "delete_all_ai_sandbox_files", "run_ai_sandbox_exec", "get_ai_sandbox_exec", "list_ai_sandbox_execs",
      "kill_ai_sandbox_exec", "close_ai_sandbox_exec_stdin", "close_ai_sandbox_stdin",
    ]);
    assert.ok(capabilities.composite_commands.some((entry: { name: string }) => entry.name === "telnyx-agent create-ai-sandbox"));
    assert.ok(capabilities.composite_commands.some((entry: { name: string }) => entry.name === "telnyx-agent create-ai-sandbox-file"));
  });
});
