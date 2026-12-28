/**
 * Agent Gateway guardrail, policy, and policy-attachment wrappers backed by
 * the Stainless-generated Telnyx Go CLI.
 *
 * The wrapper preserves generated resource, action, and flag spellings. It
 * validates only local shape requirements and requires an explicit --confirm
 * acknowledgement before destructive actions.
 */

import { telnyxCli, TelnyxCLIError } from "../telnyx-cli.ts";
import { failWith, outputJson, printError, printSuccess } from "../utils/output.ts";

type Flags = Record<string, string | boolean>;
type Occurrences = Record<string, Array<string | boolean>>;
type SafetyAction =
  | "guardrail-create"
  | "guardrail-update"
  | "guardrail-list"
  | "guardrail-delete"
  | "policy-create"
  | "policy-get"
  | "policy-update"
  | "policy-list"
  | "policy-delete"
  | "policy-attachment-create"
  | "policy-attachment-list"
  | "policy-attachment-delete";

// Guardrail, policy, and attachment actions were introduced in Telnyx Go CLI
// v0.37.0 alongside the Agent Gateway resource family.
const MINIMUM_CLI_VERSION = "0.37.0";

const ACTIONS: Record<SafetyAction, { command: string[]; list?: boolean; destructive?: boolean }> = {
  "guardrail-create": { command: ["agent-gateways:guardrails", "create"] },
  "guardrail-update": { command: ["agent-gateways:guardrails", "update"] },
  "guardrail-list": { command: ["agent-gateways:guardrails", "list"], list: true },
  "guardrail-delete": { command: ["agent-gateways:guardrails", "delete"], destructive: true },
  "policy-create": { command: ["agent-gateways:policies", "create"] },
  "policy-get": { command: ["agent-gateways:policies", "retrieve"] },
  "policy-update": { command: ["agent-gateways:policies", "update"] },
  "policy-list": { command: ["agent-gateways:policies", "list"], list: true },
  "policy-delete": { command: ["agent-gateways:policies", "delete"], destructive: true },
  "policy-attachment-create": { command: ["agent-gateways:policy-attachments", "create"] },
  "policy-attachment-list": { command: ["agent-gateways:policy-attachments", "list"], list: true },
  "policy-attachment-delete": { command: ["agent-gateways:policy-attachments", "delete"], destructive: true },
};

export const createAgentGatewayGuardrailCommand = commandFor("guardrail-create");
export const updateAgentGatewayGuardrailCommand = commandFor("guardrail-update");
export const listAgentGatewayGuardrailsCommand = commandFor("guardrail-list");
export const deleteAgentGatewayGuardrailCommand = commandFor("guardrail-delete");
export const createAgentGatewayPolicyCommand = commandFor("policy-create");
export const getAgentGatewayPolicyCommand = commandFor("policy-get");
export const updateAgentGatewayPolicyCommand = commandFor("policy-update");
export const listAgentGatewayPoliciesCommand = commandFor("policy-list");
export const deleteAgentGatewayPolicyCommand = commandFor("policy-delete");
export const createAgentGatewayPolicyAttachmentCommand = commandFor("policy-attachment-create");
export const listAgentGatewayPolicyAttachmentsCommand = commandFor("policy-attachment-list");
export const deleteAgentGatewayPolicyAttachmentCommand = commandFor("policy-attachment-delete");

function commandFor(action: SafetyAction): (flags: Flags, occurrences?: Occurrences) => Promise<void> {
  return async (flags, occurrences = {}) => {
    const jsonOutput = flags.json === true;
    const definition = ACTIONS[action];
    const args = [...definition.command];

    try {
      appendActionFlags(action, args, flags, occurrences, jsonOutput);
      if (definition.destructive && !isTrue(flags.confirm)) {
        failWith("--confirm is required to delete an Agent Gateway safety resource", jsonOutput);
      }

      const response = await telnyxCli(args, {
        minimumVersion: MINIMUM_CLI_VERSION,
        ...(definition.list ? { format: "raw" } : {}),
      });
      if (jsonOutput) {
        outputJson(response);
      } else {
        printHuman(action, response);
      }
    } catch (err) {
      const message = errorMessage(err);
      if (jsonOutput) {
        outputJson({ error: message });
      } else {
        printError(message);
      }
      process.exit(1);
    }
  };
}

function appendActionFlags(
  action: SafetyAction,
  args: string[],
  flags: Flags,
  occurrences: Occurrences,
  jsonOutput: boolean,
): void {
  switch (action) {
    case "guardrail-create":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequiredRepeated(args, flags, occurrences, "mode", jsonOutput);
      appendRequired(args, flags, "name", jsonOutput);
      appendRequired(args, flags, "type", jsonOutput);
      appendBoolean(args, flags, "always-on", jsonOutput);
      appendJsonObject(args, flags, "settings", jsonOutput);
      return;
    case "guardrail-update":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "guardrail-id", jsonOutput);
      appendBoolean(args, flags, "always-on", jsonOutput);
      appendRepeated(args, flags, occurrences, "mode", jsonOutput);
      appendOptional(args, flags, "name", jsonOutput);
      appendJsonObject(args, flags, "settings", jsonOutput);
      return;
    case "guardrail-list":
      appendRequired(args, flags, "instance-id", jsonOutput);
      return;
    case "guardrail-delete":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "guardrail-id", jsonOutput);
      return;
    case "policy-create":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "name", jsonOutput);
      appendPolicyFields(args, flags, jsonOutput);
      return;
    case "policy-get":
    case "policy-delete":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "name", jsonOutput);
      return;
    case "policy-update":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "name", jsonOutput);
      appendPolicyFields(args, flags, jsonOutput);
      return;
    case "policy-list":
      appendRequired(args, flags, "instance-id", jsonOutput);
      return;
    case "policy-attachment-create":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "policy", jsonOutput);
      appendBoolean(args, flags, "default", jsonOutput);
      appendRepeated(args, flags, occurrences, "model", jsonOutput);
      appendOptional(args, flags, "priority", jsonOutput);
      return;
    case "policy-attachment-list":
      appendRequired(args, flags, "instance-id", jsonOutput);
      return;
    case "policy-attachment-delete":
      appendRequired(args, flags, "instance-id", jsonOutput);
      appendRequired(args, flags, "attachment-id", jsonOutput);
      return;
  }
}

function appendPolicyFields(args: string[], flags: Flags, jsonOutput: boolean): void {
  appendOptional(args, flags, "base", jsonOutput);
  appendOptional(args, flags, "description", jsonOutput);
  appendJsonObject(args, flags, "guardrails", jsonOutput);
  appendOptional(args, flags, "model", jsonOutput);
  appendJsonObject(args, flags, "pipeline", jsonOutput);
}

type Scalar = string | number | boolean;

function printHuman(action: SafetyAction, response: unknown): void {
  const data = isRecord(response) && "data" in response ? response.data : response;
  if (Array.isArray(data)) {
    console.log(`\n${data.length} result${data.length === 1 ? "" : "s"} (${action}):`);
    for (const item of data) {
      const fields = scalarFields(item);
      console.log(`  - ${Object.entries(fields).map(([key, value]) => `${key}: ${value}`).join(", ") || JSON.stringify(item)}`);
    }
    return;
  }
  printSuccess("Agent Gateway safety request completed!", { Action: action, ...scalarFields(data) });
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

function appendRequiredRepeated(
  args: string[], flags: Flags, occurrences: Occurrences, name: string, jsonOutput: boolean,
): void {
  const values = occurrences[name] ?? (flags[name] === undefined ? [] : [flags[name]]);
  if (values.length === 0) failWith(`--${name} is required`, jsonOutput);
  appendRepeated(args, flags, occurrences, name, jsonOutput);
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
    if (!isRecord(parsed)) throw new Error();
  } catch {
    failWith(`--${name} must be a JSON object`, jsonOutput);
  }
  args.push(`--${name}`, value);
}

function appendBoolean(args: string[], flags: Flags, name: string, jsonOutput: boolean): void {
  const value = flags[name];
  if (value === undefined) return;
  if (value !== true && value !== false && value !== "true" && value !== "false") {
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
