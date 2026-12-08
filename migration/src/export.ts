/**
 * Exports provider configuration that lives in dashboards rather than code
 * (Twilio Studio flows, number webhooks, TwiML Apps, Messaging Services; Vapi
 * assistants; ElevenLabs agents), using the customer's own credentials from
 * their environment. Everything is written locally for the classifying agent
 * to read; nothing is sent to Telnyx and credentials are never written out.
 */
import type { Fetch } from './report/ai.js';

export interface ExportedFile {
  /** Path relative to the export folder, e.g. "studio-flows/FW123.json". */
  name: string;
  data: unknown;
}

export interface ExportResult {
  provider: string;
  files: ExportedFile[];
  /** One line per resource type: "Studio flows: 3". */
  summary: string[];
  warnings: string[];
  /** Files or folders (relative to the export folder) whose request failed: the earlier export of them is kept. */
  failed: string[];
}

type Env = Record<string, string | undefined>;

export class ExportError extends Error {}

async function getJson(fetchImpl: Fetch, url: string, headers: Record<string, string>): Promise<Record<string, unknown>> {
  const response = await fetchImpl(url, { method: 'GET', headers: { Accept: 'application/json', ...headers }, body: undefined as unknown as string, signal: AbortSignal.timeout(30_000) });
  const text = await response.text();
  if (!response.ok) {
    let detail = text.slice(0, 200);
    try {
      const parsed = JSON.parse(text);
      detail = parsed.message ?? parsed.detail ?? parsed.error?.message ?? parsed.error ?? detail;
    } catch {
      // keep raw text
    }
    throw new ExportError(`GET ${url.replace(/\?.*$/, '')} returned HTTP ${response.status}: ${detail}`);
  }
  return JSON.parse(text) as Record<string, unknown>;
}

/** Follows Twilio's two pagination styles (next_page_uri on api.twilio.com, meta.next_page_url elsewhere). */
/** Thrown when a list is longer than the export reads: the resource type counts as failed, so its earlier export is kept. */
function truncated(what: string, limit: number): ExportError {
  return new ExportError(`more than ${limit} ${what}; stopped rather than export a partial list`);
}

async function twilioList(fetchImpl: Fetch, firstUrl: string, key: string, headers: Record<string, string>, limit = 20_000): Promise<Record<string, unknown>[]> {
  const items: Record<string, unknown>[] = [];
  let url: string | null = firstUrl;
  while (url && items.length < limit) {
    const page: Record<string, unknown> = await getJson(fetchImpl, url, headers);
    items.push(...((page[key] as Record<string, unknown>[] | undefined) ?? []));
    const nextUri = page.next_page_uri as string | null | undefined;
    const nextUrl = (page.meta as { next_page_url?: string | null } | undefined)?.next_page_url;
    url = nextUrl ?? (nextUri ? `https://api.twilio.com${nextUri}` : null);
  }
  if (url) throw truncated(key.replace(/_/g, ' '), limit);
  return items;
}

const pick = (item: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.filter((k) => item[k] !== undefined).map((k) => [k, item[k]]));

export async function exportTwilio(env: Env, fetchImpl: Fetch): Promise<ExportResult> {
  const sid = env.TWILIO_ACCOUNT_SID;
  const user = env.TWILIO_API_KEY ?? sid;
  const secret = env.TWILIO_API_SECRET ?? env.TWILIO_AUTH_TOKEN;
  if (!sid || !user || !secret) {
    throw new ExportError('Set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN (or TWILIO_API_KEY and TWILIO_API_SECRET) in your environment. They are used only for read-only requests to Twilio and are never written to disk.');
  }
  const headers = { Authorization: `Basic ${Buffer.from(`${user}:${secret}`).toString('base64')}` };
  const files: ExportedFile[] = [];
  const summary: string[] = [];
  const warnings: string[] = [];
  const failed: string[] = [];
  const api = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}`;

  const numbers = await twilioList(fetchImpl, `${api}/IncomingPhoneNumbers.json?PageSize=1000`, 'incoming_phone_numbers', headers);
  files.push({
    name: 'phone-numbers.json',
    data: numbers.map((n) => pick(n, ['phone_number', 'friendly_name', 'capabilities', 'voice_url', 'voice_method', 'voice_fallback_url', 'voice_application_sid', 'status_callback', 'sms_url', 'sms_method', 'sms_fallback_url', 'sms_application_sid', 'trunk_sid', 'emergency_status', 'address_requirements', 'bundle_sid'])),
  });
  summary.push(`Phone numbers: ${numbers.length}`);

  const apps = await twilioList(fetchImpl, `${api}/Applications.json?PageSize=1000`, 'applications', headers);
  files.push({ name: 'twiml-apps.json', data: apps.map((a) => pick(a, ['sid', 'friendly_name', 'voice_url', 'voice_method', 'voice_fallback_url', 'status_callback', 'sms_url', 'sms_method', 'sms_status_callback'])) });
  summary.push(`TwiML Apps: ${apps.length}`);

  try {
    const services = await twilioList(fetchImpl, 'https://messaging.twilio.com/v1/Services?PageSize=1000', 'services', headers);
    files.push({ name: 'messaging-services.json', data: services.map((s) => pick(s, ['sid', 'friendly_name', 'inbound_request_url', 'inbound_method', 'fallback_url', 'status_callback', 'sticky_sender', 'smart_encoding', 'mms_converter', 'area_code_geomatch', 'validity_period', 'use_inbound_webhook_on_number', 'usecase', 'us_app_to_person_registered'])) });
    summary.push(`Messaging Services: ${services.length}`);
  } catch (error) {
    warnings.push(`Messaging Services not exported: ${(error as Error).message}`);
    failed.push('messaging-services.json');
  }

  try {
    const flows = await twilioList(fetchImpl, 'https://studio.twilio.com/v2/Flows?PageSize=50', 'flows', headers, 2000);
    for (const flow of flows) {
      const full = await getJson(fetchImpl, `https://studio.twilio.com/v2/Flows/${encodeURIComponent(String(flow.sid))}`, headers);
      files.push({ name: `studio-flows/${String(flow.sid)}.json`, data: pick(full, ['sid', 'friendly_name', 'status', 'revision', 'definition', 'date_updated']) });
    }
    summary.push(`Studio flows: ${flows.length}`);
  } catch (error) {
    warnings.push(`Studio flows not exported: ${(error as Error).message}`);
    failed.push('studio-flows');
  }

  return { provider: 'twilio', files, summary, warnings, failed };
}

export async function exportVapi(env: Env, fetchImpl: Fetch): Promise<ExportResult> {
  const key = env.VAPI_API_KEY ?? env.VAPI_PRIVATE_KEY;
  if (!key) throw new ExportError('Set VAPI_API_KEY (your private API key) in your environment. It is used only for read-only requests to Vapi and is never written to disk.');
  const headers = { Authorization: `Bearer ${key}` };
  const files: ExportedFile[] = [];
  const summary: string[] = [];
  const warnings: string[] = [];
  const failed: string[] = [];
  for (const [path, label, dir] of [['/assistant?limit=1000', 'Assistants', 'assistants'], ['/tool?limit=1000', 'Tools', 'tools'], ['/phone-number?limit=1000', 'Phone numbers', 'phone-numbers'], ['/squad?limit=1000', 'Squads', 'squads']] as const) {
    try {
      const list = (await getJson(fetchImpl, `https://api.vapi.ai${path}`, headers)) as unknown;
      const items = Array.isArray(list) ? (list as Record<string, unknown>[]) : [];
      // The list endpoints return at most 1000 (no cursor), so a full page may be cut short.
      if (items.length >= 1000) throw truncated(label.toLowerCase(), 999);
      for (const item of items) files.push({ name: `${dir}/${String(item.id ?? item.name ?? files.length)}.json`, data: item });
      summary.push(`${label}: ${items.length}`);
    } catch (error) {
      warnings.push(`${label} not exported: ${(error as Error).message}`);
      failed.push(dir);
    }
  }
  return { provider: 'vapi', files, summary, warnings, failed };
}

export async function exportElevenLabs(env: Env, fetchImpl: Fetch): Promise<ExportResult> {
  const key = env.ELEVENLABS_API_KEY ?? env.XI_API_KEY;
  if (!key) throw new ExportError('Set ELEVENLABS_API_KEY in your environment. It is used only for read-only requests to ElevenLabs and is never written to disk.');
  const headers = { 'xi-api-key': key };
  const files: ExportedFile[] = [];
  const summary: string[] = [];
  const warnings: string[] = [];
  const failed: string[] = [];
  const agents: Record<string, unknown>[] = [];
  let cursor: string | undefined;
  do {
    const page = await getJson(fetchImpl, `https://api.elevenlabs.io/v1/convai/agents?page_size=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, headers);
    agents.push(...((page.agents as Record<string, unknown>[] | undefined) ?? []));
    cursor = page.has_more ? (page.next_cursor as string | undefined) : undefined;
  } while (cursor && agents.length < 5000);
  if (cursor) throw truncated('agents', 5000);
  for (const agent of agents) {
    const id = String(agent.agent_id);
    files.push({ name: `agents/${id}.json`, data: await getJson(fetchImpl, `https://api.elevenlabs.io/v1/convai/agents/${encodeURIComponent(id)}`, headers) });
  }
  summary.push(`Agents: ${agents.length}`);
  // Agents reference workspace tools by id only (prompt.tool_ids); the list carries each tool_config.
  try {
    const tools: Record<string, unknown>[] = [];
    let toolCursor: string | undefined;
    do {
      const page = await getJson(fetchImpl, `https://api.elevenlabs.io/v1/convai/tools?page_size=100${toolCursor ? `&cursor=${encodeURIComponent(toolCursor)}` : ''}`, headers);
      tools.push(...((page.tools as Record<string, unknown>[] | undefined) ?? []));
      toolCursor = page.has_more ? (page.next_cursor as string | undefined) : undefined;
    } while (toolCursor && tools.length < 5000);
    if (toolCursor) throw truncated('workspace tools', 5000);
    for (const tool of tools) files.push({ name: `tools/${String(tool.id)}.json`, data: tool });
    summary.push(`Tools: ${tools.length}`);
  } catch (error) {
    warnings.push(`Workspace tools not exported, so agents' tool_ids can't be resolved: ${(error as Error).message}`);
    failed.push('tools');
  }
  try {
    const numbers = (await getJson(fetchImpl, 'https://api.elevenlabs.io/v1/convai/phone-numbers', headers)) as unknown;
    files.push({ name: 'phone-numbers.json', data: numbers });
    summary.push(`Phone numbers: ${Array.isArray(numbers) ? numbers.length : 0}`);
  } catch (error) {
    warnings.push(`Phone numbers not exported: ${(error as Error).message}`);
    failed.push('phone-numbers.json');
  }
  return { provider: 'elevenlabs', files, summary, warnings, failed };
}

export const EXPORTERS: Record<string, (env: Env, fetchImpl: Fetch) => Promise<ExportResult>> = {
  twilio: exportTwilio,
  vapi: exportVapi,
  elevenlabs: exportElevenLabs,
};

const SECRET_NAME = /secret|token|password|passwd|api[_-]?key|authorization|auth_token|private[_-]?key|signature|credential/i;

/** Credentials inside a URL: userinfo (https://user:pass@host) and secret-named query parameters. */
function redactUrlCredentials(text: string): string {
  return text
    .replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+(?::[^\s/@]*)?@/gi, '$1[redacted]@')
    .replace(/([?&;])([^=&#\s]+)=([^&#\s]*)/g, (match, sep: string, key: string) => (SECRET_NAME.test(key) ? `${sep}${key}=[redacted]` : match));
}

/**
 * Removes values that look like credentials before anything is written (Studio widgets can hold them):
 * secret-named properties, header-style { key|name: "Authorization", value } pairs, and credentials in URLs.
 */
export function redactSecrets(value: unknown): unknown {
  if (typeof value === 'string') return redactUrlCredentials(value);
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const pairName = [record.key, record.name, record.header].find((n) => typeof n === 'string') as string | undefined;
    const secretPair = pairName !== undefined && SECRET_NAME.test(pairName);
    return Object.fromEntries(
      Object.entries(record).map(([k, v]) => {
        const secret = SECRET_NAME.test(k) || (secretPair && k === 'value');
        return [k, secret && typeof v === 'string' && v !== '' ? '[redacted]' : redactSecrets(v)];
      }),
    );
  }
  return value;
}
