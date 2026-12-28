/** Mock-binary coverage for voice-design and pronunciation-dictionary actions. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const cliRoot = join(__dirname, "..");
const cliBin = process.env.TELNYX_AGENT_TEST_ENTRYPOINT ?? join(cliRoot, "bin", "telnyx-agent.mjs");
const cliRuntimeArgs = process.env.TELNYX_AGENT_TEST_ENTRYPOINT ? ["--import", "tsx"] : [];

function setupFakeTelnyx(): { logPath: string; env: NodeJS.ProcessEnv } {
  const tempDir = mkdtempSync(join(tmpdir(), "telnyx-agent-voice-assets-"));
  const binDir = join(tempDir, "bin");
  const logPath = join(tempDir, "args.jsonl");
  const fakeTelnyx = join(binDir, "telnyx");
  mkdirSync(binDir, { recursive: true });
  writeFileSync(fakeTelnyx, `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(process.env.TELNYX_FAKE_ARGS_LOG, JSON.stringify(args) + "\\n");
function value(flag) { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; }
function data(id, extra = {}) { console.log(JSON.stringify({ data: { id, ...extra } })); }
const resource = args[0];
const action = args[1];
if (resource === "voice-designs") {
  if (action === "list") console.log(JSON.stringify({ data: [{ id: "vd-1", name: "Warm" }, { id: "vd-2", name: "Bright" }], meta: { page_number: 2 } }));
  else if (action === "create") data(value("--voice-design-id") || "vd-created", { name: value("--name"), prompt: value("--prompt") });
  else if (action === "retrieve") data(value("--id"), { version: value("--version") || "latest" });
  else if (action === "rename") data(value("--id"), { name: value("--name") });
  else if (action === "download-sample") fs.writeFileSync(value("--output"), Buffer.from([0x52, 0x49, 0x46, 0x46, 0x00, 0xff, 0x80, 0x01]));
  else if (action === "delete" || action === "delete-version") data(value("--id"));
  else process.exit(2);
} else if (resource === "pronunciation-dicts") {
  if (action === "list") console.log(JSON.stringify({ data: [{ id: "pd-1", name: "Brand" }], meta: { page_number: 1 } }));
  else if (action === "create" || action === "update") data(value("--id") || "pd-created", { name: value("--name") });
  else if (action === "retrieve" || action === "delete") data(value("--id"));
  else process.exit(2);
} else process.exit(2);
`);
  chmodSync(fakeTelnyx, 0o755);
  return { logPath, env: { ...process.env, TELNYX_CLI_PATH: fakeTelnyx, TELNYX_FAKE_ARGS_LOG: logPath } };
}

function runAgent(args: string[], env: NodeJS.ProcessEnv): string {
  return execFileSync(process.execPath, [...cliRuntimeArgs, cliBin, ...args], {
    cwd: cliRoot,
    encoding: "utf8",
    env,
    timeout: 30_000,
  });
}

function runAgentFailure(args: string[], env: NodeJS.ProcessEnv): { stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [...cliRuntimeArgs, cliBin, ...args], {
    cwd: cliRoot,
    encoding: "utf8",
    env,
    timeout: 30_000,
  });
  assert.notEqual(result.status, 0, `expected command to fail: ${args.join(" ")}`);
  return { stdout: result.stdout, stderr: result.stderr };
}

function loggedArgs(logPath: string): string[][] {
  if (!existsSync(logPath)) return [];
  const contents = readFileSync(logPath, "utf8");
  assert.ok(contents.endsWith("\n"), "fake binary must write a real newline after JSON.stringify(args)");
  assert.ok(!contents.endsWith("\n\n"), "fake binary must emit one JSONL newline per invocation");
  assert.equal(contents.includes("\\n"), false, "fake binary must not log a literal backslash-n");
  return contents.trimEnd().split("\n").map((line) => JSON.parse(line) as string[]);
}

function assertFlag(args: string[], flag: string, value: string): void {
  const index = args.indexOf(flag);
  assert.notEqual(index, -1, `expected ${flag} in ${args.join(" ")}`);
  assert.equal(args[index + 1], value);
}

describe("Voice design and pronunciation dictionary commands", () => {
  it("forwards every generated voice-design create flag exactly", () => {
    const fake = setupFakeTelnyx();
    const output = runAgent([
      "create-voice-design", "--prompt", "Warm and precise", "--text", "Welcome", "--language", "English",
      "--max-new-tokens", "512", "--name", "warm", "--provider", "minimax", "--repetition-penalty", "1.1",
      "--temperature", "0.7", "--top-k", "50", "--top-p", "0.9", "--voice-design-id", "vd-existing", "--json",
    ], fake.env);
    assert.equal(JSON.parse(output).voice_design_id, "vd-existing");
    const [args] = loggedArgs(fake.logPath);
    assert.deepEqual(args.slice(0, 2), ["voice-designs", "create"]);
    for (const [flag, value] of Object.entries({
      "--prompt": "Warm and precise", "--text": "Welcome", "--language": "English", "--max-new-tokens": "512",
      "--name": "warm", "--provider": "minimax", "--repetition-penalty": "1.1", "--temperature": "0.7",
      "--top-k": "50", "--top-p": "0.9", "--voice-design-id": "vd-existing",
    })) assertFlag(args, flag, value);
    assertFlag(args, "--format", "json");
  });

  it("uses exact retrieve, list, rename, and version-delete flags", () => {
    const getFake = setupFakeTelnyx();
    assert.equal(JSON.parse(runAgent(["get-voice-design", "--id", "vd-1", "--version", "2", "--json"], getFake.env)).voice_design_id, "vd-1");
    assert.deepEqual(loggedArgs(getFake.logPath), [["voice-designs", "retrieve", "--id", "vd-1", "--version", "2", "--format", "json"]]);

    const listFake = setupFakeTelnyx();
    const list = JSON.parse(runAgent(["list-voice-designs", "--filter-name", "warm", "--page-number", "2", "--page-size", "25", "--sort", "-created_at", "--max-items", "1", "--json"], listFake.env));
    assert.deepEqual(list.voice_designs.map((design: { id: string }) => design.id), ["vd-1"]);
    assert.deepEqual(loggedArgs(listFake.logPath), [["voice-designs", "list", "--filter-name", "warm", "--page-number", "2", "--page-size", "25", "--sort", "-created_at", "--format", "raw"]]);

    const renameFake = setupFakeTelnyx();
    runAgent(["rename-voice-design", "--id", "vd-1", "--name", "Renamed", "--json"], renameFake.env);
    assert.deepEqual(loggedArgs(renameFake.logPath), [["voice-designs", "rename", "--id", "vd-1", "--name", "Renamed", "--format", "json"]]);

    const deleteFake = setupFakeTelnyx();
    const deleted = JSON.parse(runAgent(["delete-voice-design-version", "--id", "vd-1", "--version", "2", "--confirm", "--json"], deleteFake.env));
    assert.deepEqual(deleted, { voice_design_id: "vd-1", version: 2, deleted: true });
    assert.deepEqual(loggedArgs(deleteFake.logPath), [["voice-designs", "delete-version", "--id", "vd-1", "--version", "2", "--format", "json"]]);
  });

  it("requires bare confirmation for voice-design deletion and preserves binary samples", () => {
    const rejected = setupFakeTelnyx();
    const failure = runAgentFailure(["delete-voice-design", "--id", "vd-1", "--json"], rejected.env);
    assert.match(failure.stdout, /--confirm is required/);
    assert.deepEqual(loggedArgs(rejected.logPath), []);

    const valued = setupFakeTelnyx();
    const valuedFailure = runAgentFailure(["delete-voice-design", "--id", "vd-1", "--confirm", "true", "--json"], valued.env);
    assert.match(valuedFailure.stdout, /--confirm is required/);
    assert.deepEqual(loggedArgs(valued.logPath), []);

    const downloadFake = setupFakeTelnyx();
    const outputPath = join(dirname(downloadFake.logPath), "voice-design.wav");
    const output = runAgent(["download-voice-design-sample", "--id", "vd-1", "--version", "2", "--output", outputPath, "--json"], downloadFake.env);
    assert.deepEqual(JSON.parse(output), { voice_design_id: "vd-1", output: outputPath, downloaded: true });
    assert.deepEqual(readFileSync(outputPath), Buffer.from([0x52, 0x49, 0x46, 0x46, 0x00, 0xff, 0x80, 0x01]));
    assert.deepEqual(loggedArgs(downloadFake.logPath), [["voice-designs", "download-sample", "--id", "vd-1", "--version", "2", "--output", outputPath, "--format", "raw"]]);
  });

  it("forwards repeated pronunciation items and all lifecycle actions", () => {
    const alias = '{"text":"Telnyx","alias":"tel-nicks","type":"alias"}';
    const phoneme = '{"text":"cache","phoneme":"kæʃ","type":"phoneme"}';
    const createFake = setupFakeTelnyx();
    const created = JSON.parse(runAgent(["create-pronunciation-dictionary", "--name", "Brand", "--item", alias, "--item", phoneme, "--json"], createFake.env));
    assert.equal(created.pronunciation_dictionary_id, "pd-created");
    assert.deepEqual(loggedArgs(createFake.logPath), [["pronunciation-dicts", "create", "--name", "Brand", "--item", alias, "--item", phoneme, "--format", "json"]]);

    const getFake = setupFakeTelnyx();
    runAgent(["get-pronunciation-dictionary", "--id", "pd-1", "--json"], getFake.env);
    assert.deepEqual(loggedArgs(getFake.logPath), [["pronunciation-dicts", "retrieve", "--id", "pd-1", "--format", "json"]]);

    const updateFake = setupFakeTelnyx();
    runAgent(["update-pronunciation-dictionary", "--id", "pd-1", "--name", "Brand v2", "--item", alias, "--json"], updateFake.env);
    assert.deepEqual(loggedArgs(updateFake.logPath), [["pronunciation-dicts", "update", "--id", "pd-1", "--name", "Brand v2", "--item", alias, "--format", "json"]]);

    const listFake = setupFakeTelnyx();
    const list = JSON.parse(runAgent(["list-pronunciation-dictionaries", "--page-number", "2", "--page-size", "20", "--json"], listFake.env));
    assert.equal(list.count, 1);
    assert.deepEqual(loggedArgs(listFake.logPath), [["pronunciation-dicts", "list", "--page-number", "2", "--page-size", "20", "--format", "raw"]]);

    const deleteFake = setupFakeTelnyx();
    const deleted = JSON.parse(runAgent(["delete-pronunciation-dictionary", "--id", "pd-1", "--confirm", "--json"], deleteFake.env));
    assert.deepEqual(deleted, { pronunciation_dictionary_id: "pd-1", deleted: true });
    assert.deepEqual(loggedArgs(deleteFake.logPath), [["pronunciation-dicts", "delete", "--id", "pd-1", "--format", "json"]]);
  });

  it("rejects unsafe local inputs before invoking the generated CLI", () => {
    const cases: Array<{ args: string[]; expected: RegExp }> = [
      { args: ["create-voice-design", "--text", "sample", "--json"], expected: /--prompt is required/ },
      { args: ["download-voice-design-sample", "--id", "vd-1", "--output", "-", "--json"], expected: /file path/ },
      { args: ["create-pronunciation-dictionary", "--name", "Brand", "--item", "[]", "--json"], expected: /JSON object/ },
      { args: ["update-pronunciation-dictionary", "--id", "pd-1", "--json"], expected: /at least one/ },
      { args: ["delete-pronunciation-dictionary", "--id", "pd-1", "--json"], expected: /--confirm is required/ },
    ];
    for (const testCase of cases) {
      const fake = setupFakeTelnyx();
      const failure = runAgentFailure(testCase.args, fake.env);
      assert.match(`${failure.stdout}${failure.stderr}`, testCase.expected);
      assert.deepEqual(loggedArgs(fake.logPath), []);
    }
  });

  it("advertises both resources in help and capabilities", () => {
    const help = runAgent(["help"], process.env);
    const capabilities = JSON.parse(runAgent(["capabilities", "--json"], process.env));
    const commands = [
      "create-voice-design", "get-voice-design", "list-voice-designs", "rename-voice-design", "download-voice-design-sample", "delete-voice-design", "delete-voice-design-version",
      "create-pronunciation-dictionary", "get-pronunciation-dictionary", "list-pronunciation-dictionaries", "update-pronunciation-dictionary", "delete-pronunciation-dictionary",
    ];
    for (const command of commands) {
      assert.match(help, new RegExp(command));
      assert.ok(capabilities.composite_commands.some((entry: { name: string }) => entry.name === `telnyx-agent ${command}`));
    }
    const tts = capabilities.api_capabilities["🔊 Text-to-Speech"];
    assert.deepEqual(tts.find((entry: { name: string }) => entry.name === "Voice Designs").actions, ["create_voice_design", "get_voice_design", "list_voice_designs", "rename_voice_design", "download_voice_design_sample", "delete_voice_design", "delete_voice_design_version"]);
    assert.deepEqual(tts.find((entry: { name: string }) => entry.name === "Pronunciation Dictionaries").actions, ["create_pronunciation_dictionary", "get_pronunciation_dictionary", "list_pronunciation_dictionaries", "update_pronunciation_dictionary", "delete_pronunciation_dictionary"]);
  });
});
