/**
 * Agent-friendly voice-design and pronunciation-dictionary lifecycle wrappers.
 *
 * These resources are provided by the generated Telnyx Go CLI. This module
 * keeps the generated command and flag spellings intact while adding stable
 * agent command names, list envelopes, local delete confirmation, and safe
 * binary-download handling.
 */

import { telnyxCli, telnyxCliRaw, TelnyxCLIError } from "../telnyx-cli.ts";
import { outputJson, printError, printSuccess } from "../utils/output.ts";

type Flags = Record<string, string | boolean>;
type Occurrences = Record<string, Array<string | boolean>>;
type JsonRecord = Record<string, unknown>;
type ResourceKind = "voice design" | "pronunciation dictionary";

interface ListResult {
  count: number;
  items: JsonRecord[];
  meta: JsonRecord;
}

const VOICE_DESIGN_CREATE_FLAGS = [
  "language",
  "max-new-tokens",
  "name",
  "provider",
  "repetition-penalty",
  "temperature",
  "top-k",
  "top-p",
  "voice-design-id",
] as const;

export async function createVoiceDesignCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const args = [
    "voice-designs", "create",
    "--prompt", requiredString(flags, "prompt", jsonOutput),
    "--text", requiredString(flags, "text", jsonOutput),
  ];
  addOptionalStrings(args, flags, VOICE_DESIGN_CREATE_FLAGS, jsonOutput);
  await runResource("Voice design created!", "voice design", args, jsonOutput);
}

export async function getVoiceDesignCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const id = requiredString(flags, "id", jsonOutput);
  const args = ["voice-designs", "retrieve", "--id", id];
  addPositiveInteger(args, flags, "version", jsonOutput);
  await runResource("Voice design retrieved!", "voice design", args, jsonOutput, id);
}

export async function listVoiceDesignsCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const args = ["voice-designs", "list"];
  addOptionalString(args, flags, "filter-name", jsonOutput);
  addPositiveInteger(args, flags, "page-number", jsonOutput);
  addPositiveInteger(args, flags, "page-size", jsonOutput);
  addOptionalString(args, flags, "sort", jsonOutput);
  const maxItems = parseMaxItems(flags, jsonOutput);
  await runList("Voice designs retrieved!", "voice designs", args, maxItems, jsonOutput);
}

export async function renameVoiceDesignCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const id = requiredString(flags, "id", jsonOutput);
  const args = ["voice-designs", "rename", "--id", id, "--name", requiredString(flags, "name", jsonOutput)];
  await runResource("Voice design renamed!", "voice design", args, jsonOutput, id);
}

export async function downloadVoiceDesignSampleCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const id = requiredString(flags, "id", jsonOutput);
  const output = requiredOutputPath(flags, jsonOutput);
  const args = ["voice-designs", "download-sample", "--id", id];
  addPositiveInteger(args, flags, "version", jsonOutput);
  args.push("--output", output);

  try {
    // The generated Go CLI owns the file write. Keep its stdout opaque so no
    // byte sequence is decoded, trimmed, or JSON-parsed by this wrapper.
    await telnyxCliRaw(args);
    const result = { voice_design_id: id, output, downloaded: true };
    if (jsonOutput) outputJson(result);
    else printSuccess("Voice design sample downloaded!", { "Voice Design ID": id, Output: output });
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

export async function deleteVoiceDesignCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const id = requiredString(flags, "id", jsonOutput);
  requireConfirmation(flags, "delete a voice design", jsonOutput);
  await runDelete("Voice design deleted!", "voice design", ["voice-designs", "delete", "--id", id], id, jsonOutput);
}

export async function deleteVoiceDesignVersionCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const id = requiredString(flags, "id", jsonOutput);
  const version = requiredPositiveInteger(flags, "version", jsonOutput);
  requireConfirmation(flags, "delete a voice design version", jsonOutput);
  await runDelete(
    "Voice design version deleted!",
    "voice design",
    ["voice-designs", "delete-version", "--id", id, "--version", version],
    id,
    jsonOutput,
    version,
  );
}

export async function createPronunciationDictionaryCommand(flags: Flags, occurrences: Occurrences = {}): Promise<void> {
  const jsonOutput = flags.json === true;
  const args = ["pronunciation-dicts", "create", "--name", requiredString(flags, "name", jsonOutput)];
  addPronunciationItems(args, flags, occurrences, true, jsonOutput);
  await runResource("Pronunciation dictionary created!", "pronunciation dictionary", args, jsonOutput);
}

export async function getPronunciationDictionaryCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const id = requiredString(flags, "id", jsonOutput);
  await runResource(
    "Pronunciation dictionary retrieved!",
    "pronunciation dictionary",
    ["pronunciation-dicts", "retrieve", "--id", id],
    jsonOutput,
    id,
  );
}

export async function listPronunciationDictionariesCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const args = ["pronunciation-dicts", "list"];
  addPositiveInteger(args, flags, "page-number", jsonOutput);
  addPositiveInteger(args, flags, "page-size", jsonOutput);
  const maxItems = parseMaxItems(flags, jsonOutput);
  await runList("Pronunciation dictionaries retrieved!", "pronunciation dictionaries", args, maxItems, jsonOutput);
}

export async function updatePronunciationDictionaryCommand(flags: Flags, occurrences: Occurrences = {}): Promise<void> {
  const jsonOutput = flags.json === true;
  const id = requiredString(flags, "id", jsonOutput);
  const args = ["pronunciation-dicts", "update", "--id", id];
  let changes = addOptionalString(args, flags, "name", jsonOutput);
  changes += addPronunciationItems(args, flags, occurrences, false, jsonOutput);
  if (changes === 0) fail("at least one of --name or --item is required to update a pronunciation dictionary", jsonOutput);
  await runResource("Pronunciation dictionary updated!", "pronunciation dictionary", args, jsonOutput, id);
}

export async function deletePronunciationDictionaryCommand(flags: Flags): Promise<void> {
  const jsonOutput = flags.json === true;
  const id = requiredString(flags, "id", jsonOutput);
  requireConfirmation(flags, "delete a pronunciation dictionary", jsonOutput);
  await runDelete(
    "Pronunciation dictionary deleted!",
    "pronunciation dictionary",
    ["pronunciation-dicts", "delete", "--id", id],
    id,
    jsonOutput,
  );
}

async function runResource(
  title: string,
  kind: ResourceKind,
  args: string[],
  jsonOutput: boolean,
  fallbackID = "",
): Promise<void> {
  try {
    const response = await telnyxCli(args);
    const resource = asRecord(asRecord(response).data ?? response);
    const id = stringValue(resource.id) || fallbackID;
    const result = kind === "voice design"
      ? { voice_design_id: id, voice_design: resource }
      : { pronunciation_dictionary_id: id, pronunciation_dictionary: resource };
    if (jsonOutput) outputJson(result);
    else printSuccess(title, { ID: id || "(not returned)" });
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

async function runList(
  title: string,
  kind: string,
  args: string[],
  maxItems: number,
  jsonOutput: boolean,
): Promise<void> {
  try {
    // Raw preserves the REST list envelope. In raw mode the generated CLI does
    // not apply --max-items, so this applies the caller's limit locally.
    const response = await telnyxCli(args, { format: "raw" });
    const normalized = normalizeList(response, maxItems);
    const result = kind === "voice designs"
      ? { count: normalized.count, voice_designs: normalized.items, meta: normalized.meta }
      : { count: normalized.count, pronunciation_dictionaries: normalized.items, meta: normalized.meta };
    if (jsonOutput) outputJson(result);
    else printSuccess(title, { Count: normalized.count });
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

async function runDelete(
  title: string,
  kind: ResourceKind,
  args: string[],
  id: string,
  jsonOutput: boolean,
  version?: string,
): Promise<void> {
  try {
    await telnyxCli(args);
    const result = kind === "voice design"
      ? { voice_design_id: id, ...(version ? { version: Number(version) } : {}), deleted: true }
      : { pronunciation_dictionary_id: id, deleted: true };
    if (jsonOutput) outputJson(result);
    else printSuccess(title, { ID: id, ...(version ? { Version: Number(version) } : {}), Deleted: true });
  } catch (err) {
    fail(errorMessage(err), jsonOutput);
  }
}

function normalizeList(response: unknown, maxItems: number): ListResult {
  const envelope = asRecord(response);
  const values = Array.isArray(response) ? response : Array.isArray(envelope.data) ? envelope.data : [];
  const items = values.filter(isRecord);
  const limited = maxItems === -1 ? items : items.slice(0, maxItems);
  return { count: limited.length, items: limited, meta: asRecord(envelope.meta) };
}

function addPronunciationItems(
  args: string[],
  flags: Flags,
  occurrences: Occurrences,
  required: boolean,
  jsonOutput: boolean,
): number {
  const values = occurrences.item ?? (flags.item === undefined ? [] : [flags.item]);
  if (required && values.length === 0) fail("at least one --item JSON object is required", jsonOutput);
  for (const value of values) {
    if (typeof value !== "string") fail("--item must be a JSON object", jsonOutput);
    try {
      const parsed: unknown = JSON.parse(value);
      if (!isRecord(parsed)) throw new Error("not an object");
    } catch {
      fail("--item must be a JSON object", jsonOutput);
    }
    args.push("--item", value);
  }
  return values.length;
}

function addOptionalStrings(args: string[], flags: Flags, names: readonly string[], jsonOutput: boolean): void {
  for (const name of names) addOptionalString(args, flags, name, jsonOutput);
}

function addOptionalString(args: string[], flags: Flags, name: string, jsonOutput: boolean): number {
  const value = flags[name];
  if (value === undefined) return 0;
  if (typeof value !== "string" || value.length === 0) fail(`--${name} requires a value`, jsonOutput);
  args.push(`--${name}`, value);
  return 1;
}

function addPositiveInteger(args: string[], flags: Flags, name: string, jsonOutput: boolean): number {
  if (flags[name] === undefined) return 0;
  args.push(`--${name}`, requiredPositiveInteger(flags, name, jsonOutput));
  return 1;
}

function requiredPositiveInteger(flags: Flags, name: string, jsonOutput: boolean): string {
  const value = requiredString(flags, name, jsonOutput);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1) {
    fail(`--${name} must be a positive safe integer`, jsonOutput);
  }
  return value;
}

function parseMaxItems(flags: Flags, jsonOutput: boolean): number {
  if (flags["max-items"] === undefined) return -1;
  const value = requiredString(flags, "max-items", jsonOutput);
  if (!/^-?\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || (Number(value) !== -1 && Number(value) < 1)) {
    fail("--max-items must be -1 or a positive safe integer", jsonOutput);
  }
  return Number(value);
}

function requiredOutputPath(flags: Flags, jsonOutput: boolean): string {
  const output = requiredString(flags, "output", jsonOutput);
  if (output === "-") fail("--output must be a file path; stdout is not supported for binary sample downloads", jsonOutput);
  return output;
}

function requireConfirmation(flags: Flags, action: string, jsonOutput: boolean): void {
  if (flags.confirm !== true) fail(`--confirm is required to ${action}`, jsonOutput);
}

function requiredString(flags: Flags, name: string, jsonOutput: boolean): string {
  const value = flags[name];
  if (typeof value !== "string" || value.length === 0) fail(`--${name} is required`, jsonOutput);
  return value;
}

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value: unknown): string {
  return value === undefined || value === null ? "" : String(value);
}

function errorMessage(err: unknown): string {
  if (err instanceof TelnyxCLIError) return err.stderr || err.message;
  if (err instanceof Error) return err.message;
  return String(err);
}

function fail(message: string, jsonOutput: boolean): never {
  if (jsonOutput) outputJson({ error: message });
  else printError(message);
  process.exit(1);
}
