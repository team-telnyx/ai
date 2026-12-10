/**
 * Agent Gateway lifecycle and configuration wrappers backed by the
 * Stainless-generated Telnyx Go CLI.
 *
 * The wrapper deliberately preserves the generated CLI's resource and flag
 * spellings. It adds only local input validation and an explicit --confirm
 * acknowledgement for destructive actions.
 */

import { telnyxCli, TelnyxCLIError } from "../telnyx-cli.ts";
import { failWith, outputJson, printError, printSuccess } from "../utils/output.ts";

type Flags = Record<string, string | boolean>;
type Occurrences = Record<string, Array<string | boolean>>;
type GatewayAction =
  | "create"
  | "get"
  | "list"
  | "delete"
  | "retrieve-models"
  | "api-create"
  | "api-update"
  | "api-list"
  | "api-delete"
  | "mcp-server-create"
  | "mcp-server-update"
  | "mcp-server-list"
  | "mcp-server-delete";

// Agent Gateway resources were added after the v0.32 CLI bundled with this
// package, so every generated Agent Gateway action must verify its CLI first.
const MINIMUM_CLI_VERSION = "0.37.0";

const ACTIONS: Record<GatewayAction, { command: string[]; list?: boolean; destructive?: boolean }> = {
  create: { command: ["agent-gateways", "create"] },
  get: { command: ["agent-gateways", "retrieve"] },
  list: { command: ["agent-gateways", "list"], list: true },
  delete: { command: ["agent-gateways", "delete"], destructive: true },
  "retrieve-models": { command: ["agent-gateways", "retrieve-models"] },
  "api-create": { command: ["agent-gateways:apis", "create"] },
  "api-update": { command: ["agent-gateways:apis", "update"] },
  "api-list": { command: ["agent-gateways:apis", "list"], list: true },
  "api-delete": { command: ["agent-gateways:apis", "delete"], destructive: true },
  "mcp-server-create": { command: ["agent-gateways:mcp-servers", "create"] },
  "mcp-server-update": { command: ["agent-gateways:mcp-servers", "update"] },
  "mcp-server-list": { command: ["agent-gateways:mcp-servers", "list"], list: true },
  "mcp-server-delete": { command: ["agent-gateways:mcp-servers", "delete"], destructive: true },
};

export const createAgentGatewayCommand = commandFor("create");
export const getAgentGatewayCommand = commandFor("get");
export const listAgentGatewaysCommand = commandFor("list");
export const deleteAgentGatewayCommand = commandFor("delete");
export const retrieveAgentGatewayModelsCommand = commandFor("retrieve-models");
export const createAgentGatewayApiCommand = commandFor("api-create");
export const updateAgentGatewayApiCommand = commandFor("api-update");
export const listAgentGatewayApisCommand = commandFor("api-list");
export const deleteAgentGatewayApiCommand = commandFor("api-delete");
export const createAgentGatewayMcpServerCommand = commandFor("mcp-server-create");
export const updateAgentGatewayMcpServerCommand = commandFor("mcp-server-update");
export const listAgentGatewayMcpServersCommand = commandFor("mcp-server-list");
export const deleteAgentGatewayMcpServerCommand = commandFor("mcp-server-delete");

function commandFor(action: GatewayAction): (flags: Flags, occurrences?: Occurrences) => Promise<void> {
  return async (flags, occurrences = {}) => {
    const jsonOutput = flags.json === true;
    const definition = ACTIONS[action];
    const args = [...definition.command];

    try {
      appendActionFlags(action, args, flags, occurrences, jsonOutput);
      if (definition.destructive && !isTrue(flags.confirm)) {
        failWith("--confirm is required to delete an Agent Gateway resource", jsonOutput);
      }

      // Raw list output makes the Go CLI return one page and ignore
      // --max-items, so the limit is applied here instead of being forwarded.
      const maxItems = action === "list" ? parseMaxItems(flags, jsonOutput) : -1;
      const response = limitListItems(await telnyxCli(args, {
        minimumVersion: MINIMUM_CLI_VERSION,
        ...(definition.list ? { format: "raw" } : {}),
      }), maxItems);
      if (jsonOutput) {
        outputJson(response);
      } else {
        printHuman(action, response);
      }
    } catch (err) {
      failWith(errorMessage(err), jsonOutput);
    }
  };
}

function appendActionFlags(
  action: GatewayAction,
  args: string[],
  flags: Flags,
  occurrences: Occurrences,
  jsonOutput: boolean,
): void {
  switch (action) {
    case "create":
      appendRequired(args, flags, "wireguard-interface-id", jsonOutput);
      appendOptional(args, flags, "name", jsonOutput);
      return;
    case "get":
    case "delete":
    case "retrieve-models":
      appendRequired(args, flags, "instance-id", jsonOutput);
      return;
    case "list":
      appendOptional(args, flags, "page-number", jsonOutput);
      appendOptional(args, flags, "page-size", jsonOutput);
      return;
    case "api-create":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "name", jsonOutput);
      appendRequired(args, flags, "spec-url", jsonOutput);
      appendGatewayConfigFields(args, flags, occurrences, jsonOutput);
      return;
    case "api-update":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "api-id", jsonOutput);
      appendGatewayConfigFields(args, flags, occurrences, jsonOutput, true);
      return;
    case "api-list":
      appendRequired(args, flags, "instance-id", jsonOutput);
      return;
    case "api-delete":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "api-id", jsonOutput);
      return;
    case "mcp-server-create":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "name", jsonOutput);
      appendRequired(args, flags, "url", jsonOutput);
      appendGatewayConfigFields(args, flags, occurrences, jsonOutput);
      appendOptional(args, flags, "transport", jsonOutput);
      return;
    case "mcp-server-update":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "server-id", jsonOutput);
      appendOptional(args, flags, "name", jsonOutput);
      appendGatewayConfigFields(args, flags, occurrences, jsonOutput);
      appendOptional(args, flags, "transport", jsonOutput);
      appendOptional(args, flags, "url", jsonOutput);
      return;
    case "mcp-server-list":
      appendRequired(args, flags, "instance-id", jsonOutput);
      return;
    case "mcp-server-delete":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "server-id", jsonOutput);
      return;
  }
}

function appendGatewayConfigFields(
  args: string[],
  flags: Flags,
  occurrences: Occurrences,
  jsonOutput: boolean,
  includeSpecUrl = false,
): void {
  appendJsonObject(args, flags, "auth", jsonOutput);
  appendOptional(args, flags, "base-url", jsonOutput);
  appendRepeated(args, flags, occurrences, "forwarded-header", jsonOutput);
  appendBoolean(args, flags, "open-to-every-key", jsonOutput);
  if (includeSpecUrl) appendOptional(args, flags, "name", jsonOutput);
  if (includeSpecUrl) appendOptional(args, flags, "spec-url", jsonOutput);
  appendJsonObject(args, flags, "static-headers", jsonOutput);
  appendRepeated(args, flags, occurrences, "tool", jsonOutput);
}

type Scalar = string | number | boolean;

/** Human-readable output: show the fields an agent or person needs next (IDs, names, status, URLs, prices). */
function printHuman(action: GatewayAction, response: unknown): void {
  const data = isRecord(response) && "data" in response ? response.data : response;
  if (Array.isArray(data)) {
    console.log(`\n${data.length} result${data.length === 1 ? "" : "s"} (${action}):`);
    for (const item of data) {
      const fields = scalarFields(item);
      console.log(`  - ${Object.entries(fields).map(([key, value]) => `${key}: ${value}`).join(", ") || JSON.stringify(item)}`);
    }
    return;
  }
  const fields = scalarFields(data);
  printSuccess("Agent Gateway request completed!", { Action: action, ...fields });
}

function scalarFields(value: unknown): Record<string, Scalar> {
  if (!isRecord(value)) return value === undefined || value === null ? {} : { Value: String(value) };
  const fields: Record<string, Scalar> = {};
  for (const [key, field] of Object.entries(value)) {
    if (typeof field === "string" || typeof field === "number" || typeof field === "boolean") fields[key] = field;
  }
  return fields;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function appendRequired(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = stringFlag(flags, name);
  if (!value) failWith(`--${name} is required`, jsonOutput);
  args.push(`--${name}`, value);
}

function parseMaxItems(flags: Flags, jsonOutput: boolean): number {
  const value = flags["max-items"];
  if (value === undefined) return -1;
  if (typeof value !== "string" || !/^(?:-1|\d+)$/.test(value) || !Number.isSafeInteger(Number(value))) {
    failWith("--max-items must be -1 or a non-negative safe integer", jsonOutput);
  }
  return Number(value);
}

function limitListItems(response: unknown, maxItems: number): unknown {
  if (maxItems < 0) return response;
  if (Array.isArray(response)) return response.slice(0, maxItems);
  if (isRecord(response) && Array.isArray(response.data)) {
    return { ...response, data: response.data.slice(0, maxItems) };
  }
  return response;
}

function appendOptional(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = flags[name];
  if (value === undefined) return;
  if (typeof value !== "string" || value.length === 0) {
    failWith(`--${name} requires a value`, jsonOutput);
  }
  args.push(`--${name}`, value);
}

function appendRepeated(
  args: string[], flags: Flags, occurrences: Occurrences, name: string, jsonOutput: boolean,
): void {
  const values = occurrences[name] ?? (flags[name] === undefined ? [] : [flags[name]]);
  for (const value of values) {
    if (typeof value !== "string" || value.length === 0) {
      failWith(`--${name} requires a value`, jsonOutput);
    }
    args.push(`--${name}`, value);
  }
}

function appendJsonObject(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = flags[name];
  if (value === undefined) return;
  if (typeof value !== "string") failWith(`--${name} must be a JSON object`, jsonOutput);
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
  } catch {
    failWith(`--${name} must be a JSON object`, jsonOutput);
  }
  args.push(`--${name}`, value);
}

function appendBoolean(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = flags[name];
  if (value === undefined) return;
  if (value !== true && value !== false) {
    failWith(`--${name} must be true or false`, jsonOutput);
  }
  args.push(`--${name}`, String(value));
}

function stringFlag(flags: Flags, name: string): string | undefined {
  const value = flags[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function isTrue(value: string | boolean | undefined): boolean {
  return value === true || value === "true";
}

function errorMessage(err: unknown): string {
  if (err instanceof TelnyxCLIError) return err.stderr || err.message;
  if (err instanceof Error) return err.message;
  return String(err);
}
