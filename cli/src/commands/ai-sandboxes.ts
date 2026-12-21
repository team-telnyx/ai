/**
 * AI Sandbox lifecycle actions backed by Telnyx Go CLI v0.39+.
 *
 * This wrapper exposes file I/O and stdin EOF completion alongside lifecycle
 * actions. It does not attach to exec WebSockets, write stdin, or stream
 * output; use file actions, state, and pagination cursors instead.
 */

import { telnyxCli, TelnyxCLIError } from "../telnyx-cli.ts";
import { outputJson, printError, printSuccess } from "../utils/output.ts";

type Flags = Record<string, string | boolean>;
type Occurrences = Record<string, Array<string | boolean>>;
type JsonRecord = Record<string, unknown>;

const MINIMUM_CLI_VERSION = "0.39.0";
const CLI_OPTIONS = { minimumVersion: MINIMUM_CLI_VERSION } as const;

export async function createAiSandboxCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const gpuType = requiredString(flags, "gpu.type", jsonOutput);
  const gpuCount = requiredPositiveInteger(flags, "gpu.count", jsonOutput);
  const imageRef = requiredString(flags, "image.ref", jsonOutput);
  const args = [
    "ai:sandboxes", "create",
    "--gpu.type", gpuType,
    "--gpu.count", gpuCount,
    "--image.ref", imageRef,
  ];

  addString(args, flags, "name", jsonOutput);
  addJsonStringArray(args, flags, "command", jsonOutput);
  addJsonObject(args, flags, "env", jsonOutput);
  addJsonObject(args, flags, "tags", jsonOutput);
  addNonNegativeInteger(args, flags, "timeout", jsonOutput, true);
  addNonNegativeInteger(args, flags, "idle-timeout", jsonOutput);
  addNonNegativeInteger(args, flags, "queue-timeout", jsonOutput);
  addAbsolutePath(args, flags, "workdir", jsonOutput);
  addString(args, flags, "log-bucket", jsonOutput);
  addJsonStringArray(args, flags, "cidr-allowlist", jsonOutput);
  addBoolean(args, flags, "block-network", jsonOutput);
  addString(args, flags, "idempotency-key", jsonOutput);

  if (flags["block-network"] !== undefined && flags["cidr-allowlist"] !== undefined) {
    fail("--block-network and --cidr-allowlist cannot be combined", jsonOutput);
  }

  try {
    const response = await sandboxCli(args);
    presentSandbox("AI sandbox creation requested!", sandboxResult(response), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function listAiSandboxesCommand(flags: Flags, occurrences?: Occurrences): Promise<void> {
  const jsonOutput = flags.json === true;
  const args = ["ai:sandboxes", "list"];
  addString(args, flags, "name", jsonOutput);
  addPageNumber(args, flags, "page-number", jsonOutput);
  addPageSize(args, flags, "page-size", jsonOutput);
  addRepeatedStrings(args, flags, occurrences, "state", jsonOutput);
  addJsonObject(args, flags, "tag", jsonOutput);
  const maxItems = parseMaxItems(flags, jsonOutput);

  try {
    const response = await sandboxCli(args, "raw");
    presentSandboxList(sandboxListResult(response, maxItems), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function getAiSandboxCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  try {
    const response = await sandboxCli(["ai:sandboxes", "retrieve", "--sandbox-id", sandboxId]);
    presentSandbox("AI sandbox retrieved!", sandboxResult(response, sandboxId), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function waitAiSandboxCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  const args = ["ai:sandboxes", "retrieve-wait", "--sandbox-id", sandboxId];
  addNonNegativeInteger(args, flags, "timeout", jsonOutput);
  try {
    const response = await sandboxCli(args);
    presentSandbox("AI sandbox wait completed!", sandboxResult(response, sandboxId), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function getAiSandboxLogsCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  const args = ["ai:sandboxes", "retrieve-logs", "--sandbox-id", sandboxId];
  addString(args, flags, "page-after", jsonOutput);
  addPageSize(args, flags, "page-size", jsonOutput);
  addString(args, flags, "stream", jsonOutput);

  try {
    const response = await sandboxCli(args);
    const envelope = asRecord(response);
    const logs = Array.isArray(envelope.data) ? envelope.data : [];
    const result = { sandbox_id: sandboxId, count: logs.length, logs, meta: asRecord(envelope.meta) };
    if (jsonOutput) outputJson(result);
    else printSuccess("AI sandbox logs retrieved!", {
      "Sandbox ID": sandboxId,
      Entries: result.count,
      "Next page": stringValue(result.meta.next_page_after) || "(none)",
      Note: "snapshot only; output streaming is not supported by telnyx-agent",
    });
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function getAiSandboxMetricsCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  const args = ["ai:sandboxes", "retrieve-metrics", "--sandbox-id", sandboxId];
  addRfc3339(args, flags, "from", jsonOutput);
  addRfc3339(args, flags, "to", jsonOutput);

  try {
    const response = await sandboxCli(args);
    const envelope = asRecord(response);
    const result = { sandbox_id: sandboxId, metrics: envelope.data ?? response };
    if (jsonOutput) outputJson(result);
    else printSuccess("AI sandbox metrics retrieved!", { "Sandbox ID": sandboxId });
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function terminateAiSandboxCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  requireConfirm(flags, "terminate an AI sandbox", jsonOutput);
  const args = ["ai:sandboxes", "terminate", "--sandbox-id", sandboxId];
  addString(args, flags, "idempotency-key", jsonOutput);
  try {
    const response = await sandboxCli(args);
    presentSandbox("AI sandbox termination requested!", sandboxResult(response, sandboxId), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function runAiSandboxExecCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  const command = requiredJsonStringArray(flags, "command", jsonOutput);
  const args = ["ai:sandboxes:execs", "create", "--sandbox-id", sandboxId, "--command", command];
  addJsonObject(args, flags, "env", jsonOutput);
  addNonNegativeInteger(args, flags, "timeout", jsonOutput);
  addAbsolutePath(args, flags, "workdir", jsonOutput);
  addString(args, flags, "idempotency-key", jsonOutput);
  try {
    const response = await sandboxCli(args);
    presentExec("AI sandbox exec started!", execResult(response, sandboxId), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function getAiSandboxExecCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  const execId = requiredString(flags, "exec-id", jsonOutput);
  const args = ["ai:sandboxes:execs", "retrieve", "--sandbox-id", sandboxId, "--exec-id", execId];
  addNonNegativeInteger(args, flags, "wait", jsonOutput);
  try {
    const response = await sandboxCli(args);
    presentExec("AI sandbox exec retrieved!", execResult(response, sandboxId, execId), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function listAiSandboxExecsCommand(flags: Flags, occurrences?: Occurrences): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  const args = ["ai:sandboxes:execs", "list", "--sandbox-id", sandboxId];
  addPageNumber(args, flags, "page-number", jsonOutput);
  addPageSize(args, flags, "page-size", jsonOutput);
  addRepeatedStrings(args, flags, occurrences, "status", jsonOutput);
  const maxItems = parseMaxItems(flags, jsonOutput);
  try {
    const response = await sandboxCli(args, "raw");
    const envelope = asRecord(response);
    const execs = limitItems(recordArray(Array.isArray(response) ? response : envelope.data), maxItems);
    const result = { sandbox_id: sandboxId, count: execs.length, execs, meta: asRecord(envelope.meta) };
    if (jsonOutput) outputJson(result);
    else printSuccess("AI sandbox execs retrieved!", { "Sandbox ID": sandboxId, Execs: result.count });
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function killAiSandboxExecCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  const execId = requiredString(flags, "exec-id", jsonOutput);
  requireConfirm(flags, "kill an AI sandbox exec", jsonOutput);
  const args = ["ai:sandboxes:execs", "kill", "--sandbox-id", sandboxId, "--exec-id", execId];
  addString(args, flags, "signal", jsonOutput);
  addString(args, flags, "idempotency-key", jsonOutput);
  try {
    const response = await sandboxCli(args);
    presentExec("AI sandbox exec kill requested!", execResult(response, sandboxId, execId), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function createAiSandboxFileCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  const path = requiredAbsolutePath(flags, "path", jsonOutput);
  const body = requiredString(flags, "body", jsonOutput);
  const args = ["ai:sandboxes:files", "create", "--sandbox-id", sandboxId, "--path", path, "--body", body];
  addBoolean(args, flags, "directory", jsonOutput);
  addString(args, flags, "idempotency-key", jsonOutput);
  try {
    const response = await sandboxCli(args, "json", body === "-" ? await readStdin() : undefined);
    const result = { sandbox_id: sandboxId, path, file: responseDataRecord(response) };
    if (jsonOutput) outputJson(result);
    else printSuccess("AI sandbox file written!", { "Sandbox ID": sandboxId, Path: path });
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function listAiSandboxFilesCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  const path = requiredAbsolutePath(flags, "path", jsonOutput);
  const directoryListing = booleanFlag(flags, "list", jsonOutput);
  const args = ["ai:sandboxes:files", "list", "--sandbox-id", sandboxId, "--path", path];
  addBoolean(args, flags, "list", jsonOutput);
  addPageNumber(args, flags, "page-number", jsonOutput);
  addPageSize(args, flags, "page-size", jsonOutput);
  const maxItems = parseMaxItems(flags, jsonOutput);

  try {
    const raw = await sandboxRawCli(args);
    if (!directoryListing) {
      if (jsonOutput) outputJson({ sandbox_id: sandboxId, path, content_base64: raw.toString("base64") });
      else process.stdout.write(raw);
      return;
    }

    let response: unknown;
    try {
      response = JSON.parse(raw.toString("utf8"));
    } catch {
      fail("Telnyx Go CLI returned a non-JSON directory listing", jsonOutput);
    }
    const envelope = asRecord(response);
    const files = limitItems(recordArray(Array.isArray(response) ? response : envelope.data), maxItems);
    const result = { sandbox_id: sandboxId, path, count: files.length, files, meta: asRecord(envelope.meta) };
    if (jsonOutput) outputJson(result);
    else printSuccess("AI sandbox files retrieved!", { "Sandbox ID": sandboxId, Path: path, Entries: result.count });
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function deleteAllAiSandboxFilesCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  const path = requiredAbsolutePath(flags, "path", jsonOutput);
  requireConfirm(flags, "delete AI sandbox files", jsonOutput);
  const args = ["ai:sandboxes:files", "delete-all", "--sandbox-id", sandboxId, "--path", path];
  addBoolean(args, flags, "recursive", jsonOutput);
  addString(args, flags, "idempotency-key", jsonOutput);
  try {
    await sandboxCli(args);
    const result = { sandbox_id: sandboxId, path, deleted: true };
    if (jsonOutput) outputJson(result);
    else printSuccess("AI sandbox files deleted!", { "Sandbox ID": sandboxId, Path: path });
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function closeAiSandboxExecStdinCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  const execId = requiredString(flags, "exec-id", jsonOutput);
  const args = ["ai:sandboxes:execs:stdin", "close", "--sandbox-id", sandboxId, "--exec-id", execId];
  addString(args, flags, "idempotency-key", jsonOutput);
  try {
    const response = await sandboxCli(args);
    const result = { sandbox_id: sandboxId, exec_id: execId, stdin: responseDataRecord(response) };
    if (jsonOutput) outputJson(result);
    else printSuccess("AI sandbox exec stdin closed!", { "Sandbox ID": sandboxId, "Exec ID": execId });
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function closeAiSandboxStdinCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const sandboxId = requiredString(flags, "sandbox-id", jsonOutput);
  const args = ["ai:sandboxes:stdin", "close", "--sandbox-id", sandboxId];
  addString(args, flags, "idempotency-key", jsonOutput);
  try {
    const response = await sandboxCli(args);
    const result = { sandbox_id: sandboxId, stdin: responseDataRecord(response) };
    if (jsonOutput) outputJson(result);
    else printSuccess("AI sandbox stdin closed!", { "Sandbox ID": sandboxId });
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

async function sandboxCli(args: string[], format: "json" | "raw" = "json", stdin?: Buffer): Promise<unknown> {
  return telnyxCli(args, { ...CLI_OPTIONS, format, stdin });
}

async function sandboxRawCli(args: string[]): Promise<Buffer> {
  // The upstream file endpoint permits raw downloads up to 64 MiB. Keep a
  // small allowance above that boundary for process-buffer bookkeeping.
  return telnyxCli(args, {
    ...CLI_OPTIONS,
    format: "raw",
    rawResponse: "buffer",
    maxBuffer: 65 * 1024 * 1024,
  });
}

function sandboxResult(response: unknown, fallbackId = ""): { sandbox_id: string; sandbox: JsonRecord } {
  const sandbox = responseDataRecord(response);
  return { sandbox_id: stringValue(sandbox.id) || fallbackId, sandbox };
}

function execResult(response: unknown, sandboxId: string, fallbackExecId = ""): { sandbox_id: string; exec_id: string; exec: JsonRecord } {
  const exec = responseDataRecord(response);
  return { sandbox_id: sandboxId, exec_id: stringValue(exec.id) || fallbackExecId, exec };
}

function sandboxListResult(response: unknown, maxItems = -1): { count: number; sandboxes: JsonRecord[]; meta: JsonRecord } {
  const envelope = asRecord(response);
  const sandboxes = limitItems(recordArray(Array.isArray(response) ? response : envelope.data), maxItems);
  return { count: sandboxes.length, sandboxes, meta: asRecord(envelope.meta) };
}

function presentSandbox(title: string, result: { sandbox_id: string; sandbox: JsonRecord }, jsonOutput: boolean): void {
  if (jsonOutput) return outputJson(result);
  printSuccess(title, {
    "Sandbox ID": result.sandbox_id || "(not returned)",
    State: stringValue(result.sandbox.state) || "(not returned)",
    Ready: typeof result.sandbox.ready === "boolean" ? result.sandbox.ready : "(not returned)",
  });
}

function presentSandboxList(result: { count: number; sandboxes: JsonRecord[]; meta: JsonRecord }, jsonOutput: boolean): void {
  if (jsonOutput) return outputJson(result);
  printSuccess("AI sandboxes retrieved!", { Count: result.count });
  for (const sandbox of result.sandboxes) {
    console.log(`  • ${stringValue(sandbox.name) || "(unnamed)"} — ${stringValue(sandbox.id) || "(unknown)"} · ${stringValue(sandbox.state) || "unknown"}`);
  }
  if (result.count === 0) console.log("  (no AI sandboxes returned)");
  console.log();
}

function presentExec(title: string, result: { sandbox_id: string; exec_id: string; exec: JsonRecord }, jsonOutput: boolean): void {
  if (jsonOutput) return outputJson(result);
  printSuccess(title, {
    "Sandbox ID": result.sandbox_id,
    "Exec ID": result.exec_id || "(not returned)",
    Status: stringValue(result.exec.status) || "(not returned)",
  });
}

function requiredString(flags: Flags, name: string, jsonOutput: boolean): string {
  const value = optionalString(flags, name);
  if (!value?.trim()) fail(`--${name} is required`, jsonOutput);
  return value;
}

function requiredAbsolutePath(flags: Flags, name: string, jsonOutput: boolean): string {
  const value = requiredString(flags, name, jsonOutput);
  if (!value.startsWith("/")) fail(`--${name} must be an absolute path`, jsonOutput);
  return value;
}

function requiredPositiveInteger(flags: Flags, name: string, jsonOutput: boolean): string {
  const value = requiredString(flags, name, jsonOutput);
  if (!/^\d+$/.test(value) || Number(value) < 1) fail(`--${name} must be a positive integer`, jsonOutput);
  return value;
}

function requiredJsonStringArray(flags: Flags, name: string, jsonOutput: boolean): string {
  const value = requiredString(flags, name, jsonOutput);
  validateJsonStringArray(value, name, jsonOutput, false);
  return value;
}

function addString(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = flags[name];
  if (value === undefined) return;
  if (typeof value !== "string" || value.length === 0) fail(`--${name} requires a value`, jsonOutput);
  args.push(`--${name}`, value);
}

function addJsonObject(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = flags[name];
  if (value === undefined) return;
  if (typeof value !== "string") fail(`--${name} must be a JSON object`, jsonOutput);
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
  } catch {
    fail(`--${name} must be a JSON object`, jsonOutput);
  }
  args.push(`--${name}`, value);
}

function addJsonStringArray(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = flags[name];
  if (value === undefined) return;
  if (typeof value !== "string") fail(`--${name} must be a JSON array of strings`, jsonOutput);
  validateJsonStringArray(value, name, jsonOutput, true);
  args.push(`--${name}`, value);
}

function validateJsonStringArray(value: string, name: string, jsonOutput: boolean, permitEmpty: boolean): void {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed) || (!permitEmpty && parsed.length === 0) || parsed.some((item) => typeof item !== "string")) throw new Error();
    // A command argv may hold empty arguments, but its executable can't be
    // empty; other string arrays (such as CIDRs) have no empty entries.
    const nonEmpty = name === "command" ? parsed.slice(0, 1) : parsed;
    if (nonEmpty.some((item) => item.length === 0)) throw new Error();
  } catch {
    fail(`--${name} must be a${permitEmpty ? "" : " non-empty"} JSON array of strings`, jsonOutput);
  }
}

function addNonNegativeInteger(args: string[], flags: Flags, name: string, jsonOutput: boolean, allowNull = false): void {
  const value = flags[name];
  if (value === undefined) return;
  if (allowNull && value === "null") {
    args.push(`--${name}`, value);
    return;
  }
  if (typeof value !== "string" || !/^\d+$/.test(value)) fail(`--${name} must be a non-negative integer${allowNull ? " or null" : ""}`, jsonOutput);
  args.push(`--${name}`, value);
}

function addPageNumber(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = flags[name];
  if (value === undefined) return;
  if (typeof value !== "string" || !/^\d+$/.test(value) || Number(value) < 1) fail(`--${name} must be a positive integer`, jsonOutput);
  args.push(`--${name}`, value);
}

function addPageSize(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = flags[name];
  if (value === undefined) return;
  if (typeof value !== "string" || !/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 100) fail(`--${name} must be an integer between 1 and 100`, jsonOutput);
  args.push(`--${name}`, value);
}

// Raw list output makes the Go CLI return one page and ignore --max-items, so
// the limit is applied here to the returned page instead of being forwarded.
function parseMaxItems(flags: Flags, jsonOutput: boolean): number {
  const value = flags["max-items"];
  if (value === undefined) return -1;
  if (typeof value !== "string" || !/^(?:-1|\d+)$/.test(value) || !Number.isSafeInteger(Number(value))) {
    fail("--max-items must be -1 or a non-negative integer", jsonOutput);
  }
  return Number(value);
}

function limitItems<T>(items: T[], maxItems: number): T[] {
  return maxItems < 0 ? items : items.slice(0, maxItems);
}

function addRepeatedStrings(args: string[], flags: Flags, occurrences: Occurrences | undefined, name: string, jsonOutput: boolean): void {
  const values = occurrences?.[name] ?? (flags[name] === undefined ? [] : [flags[name]]);
  for (const value of values) {
    if (typeof value !== "string" || value.length === 0) fail(`--${name} requires a value`, jsonOutput);
    for (const item of value.split(",").map((item) => item.trim()).filter(Boolean)) args.push(`--${name}`, item);
  }
}

function addAbsolutePath(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = flags[name];
  if (value === undefined) return;
  if (typeof value !== "string" || !value.startsWith("/")) fail(`--${name} must be an absolute path`, jsonOutput);
  args.push(`--${name}`, value);
}

function addBoolean(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = flags[name];
  if (value === undefined) return;
  if (value === true || value === "true") args.push(`--${name}=true`);
  else if (value === false || value === "false") args.push(`--${name}=false`);
  else fail(`--${name} must be true or false`, jsonOutput);
}

function booleanFlag(flags: Flags, name: string, jsonOutput: boolean): boolean {
  const value = flags[name];
  if (value === undefined) return false;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  fail(`--${name} must be true or false`, jsonOutput);
}

function addRfc3339(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = flags[name];
  if (value === undefined) return;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || Number.isNaN(Date.parse(value))) {
    fail(`--${name} must be an RFC 3339 timestamp with a UTC offset`, jsonOutput);
  }
  args.push(`--${name}`, value);
}

function requireConfirm(flags: Flags, action: string, jsonOutput: boolean): void {
  if (flags.confirm !== true) fail(`--confirm is required to ${action}`, jsonOutput);
}

function optionalString(flags: Flags, name: string): string | undefined {
  return typeof flags[name] === "string" ? flags[name] as string : undefined;
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function responseDataRecord(response: unknown): JsonRecord {
  const envelope = asRecord(response);
  return asRecord(envelope.data ?? response);
}

function recordArray(value: unknown): JsonRecord[] {
  return Array.isArray(value)
    ? value.filter((item): item is JsonRecord => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    : [];
}

function stringValue(value: unknown): string {
  return value === undefined || value === null ? "" : String(value);
}

function fail(message: string, jsonOutput: boolean): never {
  if (jsonOutput) outputJson({ error: message });
  else printError(message);
  process.exit(1);
}

function errorMessage(err: unknown): string {
  if (err instanceof TelnyxCLIError) return err.stderr || err.message;
  if (err instanceof Error) return err.message;
  return String(err);
}

async function readStdin(): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}
