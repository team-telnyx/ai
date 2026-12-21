/**
 * Focused Telnyx AI Mission definition, execution, and observability actions
 * backed by the Telnyx Go CLI v0.40.0.
 *
 * This intentionally excludes subordinate mission configuration surfaces (plan,
 * knowledge bases, MCP servers, tools, and Telnyx-agent linking).
 */

import { telnyxCli, TelnyxCLIError } from "../telnyx-cli.ts";
import { outputJson, printError, printSuccess } from "../utils/output.ts";

type Flags = Record<string, string | boolean>;
type JsonRecord = Record<string, unknown>;

const MISSION_CLI_OPTIONS = { minimumVersion: "0.40.0" } as const;

export async function createAiMissionCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const name = requiredString(flags, "name", jsonOutput);
  const args = ["ai:missions", "create", "--name", name];
  addMissionFields(args, flags, jsonOutput, true);

  try {
    presentMission("AI mission created!", normalizeMission(await missionCli(args)), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function getAiMissionCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const missionId = requiredString(flags, "mission-id", jsonOutput);
  try {
    presentMission("AI mission retrieved!", normalizeMission(await missionCli([
      "ai:missions", "retrieve", "--mission-id", missionId,
    ]), missionId), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function listAiMissionsCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const args = ["ai:missions", "list"];
  addPagination(args, flags, jsonOutput);
  const maxItems = addMaxItems(args, flags, jsonOutput);
  try {
    presentMissionList(normalizeList(await missionCli(args, "raw"), maxItems), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function updateAiMissionCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const missionId = requiredString(flags, "mission-id", jsonOutput);
  const args = ["ai:missions", "update-mission", "--mission-id", missionId];
  addMissionFields(args, flags, jsonOutput, false);
  if (args.length === 4) fail("at least one AI mission field must be supplied for update", jsonOutput);

  try {
    presentMission("AI mission updated!", normalizeMission(await missionCli(args), missionId), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function deleteAiMissionCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const missionId = requiredString(flags, "mission-id", jsonOutput);
  requireConfirm(flags, "delete an AI mission", jsonOutput);
  try {
    await missionCli(["ai:missions", "delete-mission", "--mission-id", missionId]);
    presentDeleted("AI mission deleted!", { mission_id: missionId, deleted: true }, jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function createAiMissionRunCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const missionId = requiredString(flags, "mission-id", jsonOutput);
  const args = ["ai:missions:runs", "create", "--mission-id", missionId];
  addJsonObject(args, flags, "input", jsonOutput);
  addJsonObject(args, flags, "metadata", jsonOutput);
  try {
    presentRun("AI mission run created!", normalizeRun(await missionCli(args), missionId), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function getAiMissionRunCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const missionId = requiredString(flags, "mission-id", jsonOutput);
  const runId = requiredString(flags, "run-id", jsonOutput);
  try {
    presentRun("AI mission run retrieved!", normalizeRun(await missionCli([
      "ai:missions:runs", "retrieve", "--mission-id", missionId, "--run-id", runId,
    ]), missionId, runId), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function listAiMissionRunsCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const missionId = requiredString(flags, "mission-id", jsonOutput);
  const args = ["ai:missions:runs", "list", "--mission-id", missionId];
  addPagination(args, flags, jsonOutput);
  addOptionalString(args, flags, "status", jsonOutput);
  const maxItems = addMaxItems(args, flags, jsonOutput);
  try {
    presentRunList(missionId, normalizeList(await missionCli(args, "raw"), maxItems), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function pauseAiMissionRunCommand(flags: Flags): Promise<void> {
  return changeRunState(flags, "pause-run", "paused");
}

export async function resumeAiMissionRunCommand(flags: Flags): Promise<void> {
  return changeRunState(flags, "resume-run", "resumed");
}

export async function cancelAiMissionRunCommand(flags: Flags): Promise<void> {
  return changeRunState(flags, "cancel-run", "cancelled");
}

export async function listAiMissionRunEventsCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const missionId = requiredString(flags, "mission-id", jsonOutput);
  const runId = requiredString(flags, "run-id", jsonOutput);
  const args = ["ai:missions:runs:events", "list", "--mission-id", missionId, "--run-id", runId];
  addOptionalString(args, flags, "agent-id", jsonOutput);
  addPagination(args, flags, jsonOutput);
  addOptionalString(args, flags, "step-id", jsonOutput);
  addOptionalString(args, flags, "type", jsonOutput);
  const maxItems = addMaxItems(args, flags, jsonOutput);
  try {
    presentEventList(missionId, runId, normalizeList(await missionCli(args, "raw"), maxItems), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function getAiMissionRunEventCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const missionId = requiredString(flags, "mission-id", jsonOutput);
  const runId = requiredString(flags, "run-id", jsonOutput);
  const eventId = requiredString(flags, "event-id", jsonOutput);
  try {
    presentEvent("AI mission run event retrieved!", normalizeEvent(await missionCli([
      "ai:missions:runs:events", "get-event-details", "--mission-id", missionId,
      "--run-id", runId, "--event-id", eventId,
    ]), missionId, runId, eventId), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

async function changeRunState(
  flags: Flags,
  action: "pause-run" | "resume-run" | "cancel-run",
  state: "paused" | "resumed" | "cancelled",
): Promise<void> {
  const jsonOutput = flags.json === true;
  const missionId = requiredString(flags, "mission-id", jsonOutput);
  const runId = requiredString(flags, "run-id", jsonOutput);
  try {
    presentRun(`AI mission run ${state}!`, normalizeRun(await missionCli([
      "ai:missions:runs", action, "--mission-id", missionId, "--run-id", runId,
    ]), missionId, runId), jsonOutput);
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

async function missionCli(args: string[], format: "json" | "raw" = "json"): Promise<unknown> {
  return telnyxCli(args, { ...MISSION_CLI_OPTIONS, format });
}

function addMissionFields(args: string[], flags: Flags, jsonOutput: boolean, creating: boolean): void {
  addOptionalString(args, flags, "description", jsonOutput);
  addExecutionMode(args, flags, jsonOutput);
  addOptionalString(args, flags, "instructions", jsonOutput);
  addJsonObject(args, flags, "metadata", jsonOutput);
  addOptionalString(args, flags, "model", jsonOutput);
  if (!creating) addOptionalString(args, flags, "name", jsonOutput);
}

function addExecutionMode(args: string[], flags: Flags, jsonOutput: boolean): void {
  const value = flags["execution-mode"];
  if (value === undefined) return;
  if (value !== "external" && value !== "managed") {
    fail("--execution-mode must be external or managed", jsonOutput);
  }
  args.push("--execution-mode", value);
}

function addOptionalString(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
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

function addPagination(args: string[], flags: Flags, jsonOutput: boolean): void {
  for (const name of ["page-number", "page-size"]) {
    const value = flags[name];
    if (value === undefined) continue;
    if (typeof value !== "string" || !/^\d+$/.test(value) || Number(value) < 1 || (name === "page-size" && Number(value) > 100)) {
      fail(`--${name} must be ${name === "page-size" ? "an integer between 1 and 100" : "a positive integer"}`, jsonOutput);
    }
    args.push(`--${name}`, value);
  }
}

function addMaxItems(args: string[], flags: Flags, jsonOutput: boolean): number {
  const value = flags["max-items"];
  if (value === undefined) return -1;
  if (typeof value !== "string" || !/^(?:-1|\d+)$/.test(value) || !Number.isSafeInteger(Number(value))) {
    fail("--max-items must be -1 or a non-negative integer", jsonOutput);
  }
  return Number(value);
}

function requiredString(flags: Flags, name: string, jsonOutput: boolean): string {
  const value = flags[name];
  if (typeof value !== "string" || value.length === 0) fail(`--${name} is required`, jsonOutput);
  return value;
}

function requireConfirm(flags: Flags, action: string, jsonOutput: boolean): void {
  if (flags.confirm !== true) fail(`--confirm is required to ${action}`, jsonOutput);
}

function normalizeMission(response: unknown, fallbackId = ""): { mission_id: string; ai_mission: JsonRecord } {
  const aiMission = responseDataRecord(response);
  return { mission_id: stringValue(aiMission.id) || fallbackId, ai_mission: aiMission };
}

function normalizeRun(response: unknown, missionId: string, fallbackRunId = ""): { mission_id: string; run_id: string; ai_mission_run: JsonRecord } {
  const aiMissionRun = responseDataRecord(response);
  return { mission_id: missionId, run_id: stringValue(aiMissionRun.id) || fallbackRunId, ai_mission_run: aiMissionRun };
}

function normalizeEvent(response: unknown, missionId: string, runId: string, fallbackEventId = ""): { mission_id: string; run_id: string; event_id: string; ai_mission_run_event: JsonRecord } {
  const aiMissionRunEvent = responseDataRecord(response);
  return {
    mission_id: missionId,
    run_id: runId,
    event_id: stringValue(aiMissionRunEvent.id) || fallbackEventId,
    ai_mission_run_event: aiMissionRunEvent,
  };
}

function normalizeList(response: unknown, maxItems: number): { count: number; items: JsonRecord[]; meta: JsonRecord } {
  const envelope = asRecord(response);
  const source = Array.isArray(response) ? response : envelope.data;
  const allItems = Array.isArray(source)
    ? source.filter((item): item is JsonRecord => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    : [];
  const items = maxItems < 0 ? allItems : allItems.slice(0, maxItems);
  return { count: items.length, items, meta: asRecord(envelope.meta) };
}

function presentMission(title: string, result: { mission_id: string; ai_mission: JsonRecord }, jsonOutput: boolean): void {
  if (jsonOutput) return outputJson(result);
  printSuccess(title, { "Mission ID": result.mission_id || "(not returned)", Name: stringValue(result.ai_mission.name) || "(unnamed)" });
}

function presentMissionList(result: { count: number; items: JsonRecord[]; meta: JsonRecord }, jsonOutput: boolean): void {
  const output = { count: result.count, ai_missions: result.items, meta: result.meta };
  if (jsonOutput) return outputJson(output);
  printSuccess("AI missions retrieved!", { Count: result.count });
  for (const mission of result.items) console.log(`  • ${stringValue(mission.name) || "(unnamed)"} — ${stringValue(mission.id) || "(unknown)"}`);
  if (result.count === 0) console.log("  (no AI missions returned)");
  console.log();
}

function presentRun(title: string, result: { mission_id: string; run_id: string; ai_mission_run: JsonRecord }, jsonOutput: boolean): void {
  if (jsonOutput) return outputJson(result);
  printSuccess(title, { "Mission ID": result.mission_id, "Run ID": result.run_id || "(not returned)", Status: stringValue(result.ai_mission_run.status) || "(not returned)" });
}

function presentRunList(missionId: string, result: { count: number; items: JsonRecord[]; meta: JsonRecord }, jsonOutput: boolean): void {
  const output = { mission_id: missionId, count: result.count, ai_mission_runs: result.items, meta: result.meta };
  if (jsonOutput) return outputJson(output);
  printSuccess("AI mission runs retrieved!", { "Mission ID": missionId, Count: result.count });
  for (const run of result.items) console.log(`  • ${stringValue(run.id) || "(unknown)"} — ${stringValue(run.status) || "unknown"}`);
  if (result.count === 0) console.log("  (no AI mission runs returned)");
  console.log();
}

function presentEvent(title: string, result: { mission_id: string; run_id: string; event_id: string; ai_mission_run_event: JsonRecord }, jsonOutput: boolean): void {
  if (jsonOutput) return outputJson(result);
  printSuccess(title, { "Mission ID": result.mission_id, "Run ID": result.run_id, "Event ID": result.event_id || "(not returned)", Type: stringValue(result.ai_mission_run_event.type) || "(not returned)" });
}

function presentEventList(missionId: string, runId: string, result: { count: number; items: JsonRecord[]; meta: JsonRecord }, jsonOutput: boolean): void {
  const output = { mission_id: missionId, run_id: runId, count: result.count, ai_mission_run_events: result.items, meta: result.meta };
  if (jsonOutput) return outputJson(output);
  printSuccess("AI mission run events retrieved!", { "Mission ID": missionId, "Run ID": runId, Count: result.count });
  for (const event of result.items) console.log(`  • ${stringValue(event.type) || "(unknown)"} — ${stringValue(event.id) || "(unknown)"}`);
  if (result.count === 0) console.log("  (no AI mission run events returned)");
  console.log();
}

function presentDeleted(title: string, result: { mission_id: string; deleted: true }, jsonOutput: boolean): void {
  if (jsonOutput) return outputJson(result);
  printSuccess(title, { "Mission ID": result.mission_id });
}

function responseDataRecord(response: unknown): JsonRecord {
  const envelope = asRecord(response);
  return asRecord(envelope.data ?? response);
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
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
