/**
 * telnyx-agent whatsapp-templates — Manage WhatsApp message templates.
 *
 * Default (list) mode lists templates for a WABA, optionally filtered by status.
 * Create mode (--create) submits a new template for approval. Retrieve, update,
 * and delete modes operate on one template selected by --template-id.
 *
 * Direct REST (AIF-326): the pinned Go CLI (v0.21.0) built a doubled URL path
 * `/v2/v2/whatsapp/message_templates`, so every whatsapp resource-listing/create
 * command 404'd (error 10005). The base URL already ends in `/v2`, so we call
 * the resource paths (`/whatsapp/message_templates`) directly and avoid the Go
 * CLI entirely for these commands.
 *
 * List filtering (live-API bug): the API returns `waba_id: null` on template
 * records, so a server-side `filter[waba_id]=<id>` matches nothing and the list
 * always came back empty even when approved templates exist. In list mode we no
 * longer send that filter and `--waba-id` is optional; if an id is given AND the
 * records actually carry a waba_id we filter client-side, otherwise we list all.
 * Create mode still requires `--waba-id`.
 */

import { TelnyxClient, TelnyxAPIError } from "../client.ts";
import { printSuccess, printError, outputJson } from "../utils/output.ts";

interface WhatsappTemplate {
  name: string;
  language: string;
  category: string;
  status: string;
  id?: string;
}

interface WhatsappTemplatesListResult {
  waba_id: string;
  templates: WhatsappTemplate[];
}

interface WhatsappTemplateCreateResult {
  waba_id: string;
  name: string;
  language: string;
  category: string;
  template_id?: string;
  status: string;
}

interface WhatsappTemplateResult {
  template_id: string;
  template: Record<string, unknown>;
}

interface WhatsappTemplateDeleteResult {
  template_id: string;
  deleted: true;
}

type TemplateMode = "create" | "get" | "update" | "delete" | "list";

const EXPLICIT_MODES: Exclude<TemplateMode, "list">[] = ["create", "get", "update", "delete"];

export async function whatsappTemplatesCommand(flags: Record<string, string | boolean>): Promise<void> {
  const jsonOutput = flags.json === true;
  const wabaId = flags["waba-id"] as string;
  const name = flags.name as string;
  const language = (flags.language as string) || "en_US";
  const category = flags.category as string;
  const component = flags.component as string;
  const status = flags.status as string;
  const mode = templateMode(flags, jsonOutput);

  // --waba-id is only required for create (see header note on the list-filter
  // live bug). List mode works without it.
  if (mode === "create" && !wabaId) {
    printError("--waba-id is required for --create");
    process.exit(1);
  }

  try {
    if (mode === "create") {
      // Create mode
      if (!name || !category || !component) {
        printError(
          "Create mode requires --name, --category (UTILITY|MARKETING|AUTHENTICATION), and --component (JSON array)",
        );
        process.exit(1);
      }
      // Validate and expand the component JSON
      // Go CLI v0.21: --component is Flag[[]map[string]any] — requestflag appends one map
      // per --component occurrence. A JSON array as a single value is rejected.
      const components = parseComponents(component);

      const client = new TelnyxClient();
      const res = await client.post("/whatsapp/message_templates", {
        waba_id: wabaId,
        name,
        language,
        category,
        components,
      });
      const data = responseData(res);
      const templateId = String(data.id ?? "");

      const result: WhatsappTemplateCreateResult = {
        waba_id: wabaId,
        name,
        language,
        category,
        template_id: templateId || undefined,
        status: String(data.status ?? "PENDING"),
      };

      if (jsonOutput) {
        outputJson(result);
      } else {
        printSuccess("WhatsApp template created!", {
          "WABA ID": wabaId,
          Name: name,
          Language: language,
          Category: category,
          "Template ID": templateId || "—",
          Status: String(data.status ?? "PENDING"),
        });
      }
    } else if (mode === "get") {
      const templateId = requiredTemplateId(flags, jsonOutput);
      const client = new TelnyxClient();
      const res = await client.get(templatePath(templateId));
      presentTemplate("WhatsApp template retrieved!", templateId, responseData(res), jsonOutput);
    } else if (mode === "update") {
      const templateId = requiredTemplateId(flags, jsonOutput);
      if (!category && !component) {
        printError("Update mode requires at least one of --category or --component (JSON array)");
        process.exit(1);
      }

      const body: Record<string, unknown> = {};
      if (category) body.category = category;
      if (component) body.components = parseComponents(component);

      const client = new TelnyxClient();
      const res = await client.patch(templatePath(templateId), body);
      presentTemplate("WhatsApp template updated!", templateId, responseData(res), jsonOutput);
    } else if (mode === "delete") {
      const templateId = requiredTemplateId(flags, jsonOutput);
      if (flags.confirm !== true) {
        printError("--confirm is required to delete a WhatsApp template");
        process.exit(1);
      }

      const client = new TelnyxClient();
      await client.delete(templatePath(templateId));
      const result: WhatsappTemplateDeleteResult = { template_id: templateId, deleted: true };
      if (jsonOutput) {
        outputJson(result);
      } else {
        printSuccess("WhatsApp template deleted!", { "Template ID": templateId, Deleted: true });
      }
    } else {
      // List mode (default) — GET /v2/whatsapp/message_templates.
      // Do NOT send filter[waba_id]: the API returns waba_id: null on records so
      // that server-side filter matches nothing (always-empty bug). We fetch
      // unfiltered and, only if the caller passed --waba-id AND the records
      // actually carry waba_id, we narrow client-side.
      const client = new TelnyxClient();
      const params: Record<string, unknown> = {};
      if (status) params["filter[status]"] = status;
      const res = await client.get("/whatsapp/message_templates", params);
      const raw = ((res.data as Array<Record<string, unknown>>) ?? (Array.isArray(res) ? res : [])) as Array<Record<string, unknown>>;

      let scoped = raw;
      if (wabaId) {
        // Distinguish two cases:
        //  (a) records carry no waba_id at all (API returns waba_id: null on
        //      every row) — we cannot narrow, so keep the full list rather than
        //      hiding everything (the always-empty bug we're fixing).
        //  (b) records DO carry waba_id values — narrow to the requested WABA,
        //      even if that yields zero matches (an empty result is correct; we
        //      must not fall back to templates from other WABAs).
        const anyHasWabaId = raw.some((t) => t.waba_id != null);
        if (anyHasWabaId) {
          scoped = raw.filter((t) => t.waba_id != null && String(t.waba_id) === wabaId);
        }
      }

      const templates: WhatsappTemplate[] = scoped.map((t) => ({
        name: String(t.name ?? ""),
        language: String(t.language ?? ""),
        category: String(t.category ?? ""),
        status: String(t.status ?? ""),
        id: t.id ? String(t.id) : undefined,
      }));

      const result: WhatsappTemplatesListResult = { waba_id: wabaId ?? "", templates };

      if (jsonOutput) {
        outputJson(result);
      } else {
        console.log("\n📋 WhatsApp Templates\n");
        if (!templates.length) {
          console.log("  No templates found.");
        } else {
          for (const t of templates) {
            console.log(`  ${t.name} [${t.status}]`);
            console.log(`    language: ${t.language}, category: ${t.category}${t.id ? `, id: ${t.id}` : ""}`);
          }
        }
        console.log();
      }
    }
  } catch (err) {
    if (jsonOutput) {
      outputJson({ waba_id: wabaId, status: "failed", error: errorMsg(err) });
    } else {
      printError(errorMsg(err));
    }
    process.exit(1);
  }
}

function templateMode(flags: Record<string, string | boolean>, jsonOutput: boolean): TemplateMode {
  for (const mode of EXPLICIT_MODES) {
    if (flags[mode] !== undefined && flags[mode] !== true) {
      if (jsonOutput) {
        outputJson({ error: `--${mode} must be provided without a value` });
      } else {
        printError(`--${mode} must be provided without a value`);
      }
      process.exit(1);
    }
  }

  const selected = EXPLICIT_MODES.filter((mode) => flags[mode] === true);
  if (selected.length > 1) {
    const message = `--${selected.join(", --")} are mutually exclusive; choose one mode`;
    if (jsonOutput) {
      outputJson({ error: message });
    } else {
      printError(message);
    }
    process.exit(1);
  }
  return selected[0] ?? "list";
}

function requiredTemplateId(flags: Record<string, string | boolean>, jsonOutput: boolean): string {
  const templateId = flags["template-id"];
  if (typeof templateId !== "string" || !templateId) {
    if (jsonOutput) {
      outputJson({ error: "--template-id is required for this mode" });
    } else {
      printError("--template-id is required for this mode");
    }
    process.exit(1);
  }
  return templateId as string;
}

function templatePath(templateId: string): string {
  return `/whatsapp/message_templates/${encodeURIComponent(templateId)}`;
}

function parseComponents(component: string): Array<Record<string, unknown>> {
  try {
    const parsed = JSON.parse(component);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    printError("--component must be valid JSON");
    process.exit(1);
    return [];
  }
}

function responseData(response: Record<string, unknown>): Record<string, unknown> {
  const data = response.data ?? response;
  return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : {};
}

function presentTemplate(
  title: string,
  templateId: string,
  template: Record<string, unknown>,
  jsonOutput: boolean,
): void {
  const result: WhatsappTemplateResult = {
    template_id: typeof template.id === "string" ? template.id : templateId,
    template,
  };
  if (jsonOutput) {
    outputJson(result);
  } else {
    printSuccess(title, {
      "Template ID": result.template_id,
      Name: typeof template.name === "string" ? template.name : "—",
      Category: typeof template.category === "string" ? template.category : "—",
      Status: typeof template.status === "string" ? template.status : "—",
    });
  }
}

function errorMsg(err: unknown): string {
  if (err instanceof TelnyxAPIError) return err.detail || err.message;
  if (err instanceof Error) return err.message;
  return String(err);
}
