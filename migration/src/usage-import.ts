/**
 * Turns a provider's usage export into usage.json quantities (monthly, per rate
 * key) so the report's cost comparison uses real volumes. Runs locally; the
 * export never leaves the machine.
 */
import type { RateKey } from './pricing.js';

export interface UsageRecord {
  category: string;
  count: number | null;
  usage: number | null;
  start?: string;
  end?: string;
}

interface CategoryRule {
  key: RateKey;
  /** Which column holds the billed quantity for this rate key. */
  field: 'usage' | 'count';
}

/**
 * Twilio Usage Records categories (https://www.twilio.com/docs/usage/api/usage-record).
 * Only leaf categories: rollups such as calls, calls-inbound, sms, mms,
 * phonenumbers, recordings, lookups and totalprice would double count.
 */
export const TWILIO_CATEGORIES: Record<string, CategoryRule> = {
  'calls-outbound': { key: 'voice_outbound_local_per_min', field: 'usage' },
  'calls-inbound-local': { key: 'voice_inbound_local_per_min', field: 'usage' },
  'calls-inbound-tollfree': { key: 'voice_inbound_tollfree_per_min', field: 'usage' },
  'calls-client': { key: 'webrtc_client_per_min', field: 'usage' },
  'trunking-termination': { key: 'sip_trunk_outbound_per_min', field: 'usage' },
  'trunking-origination': { key: 'sip_trunk_inbound_per_min', field: 'usage' },
  'sms-outbound': { key: 'sms_outbound_per_segment', field: 'usage' },
  'sms-inbound': { key: 'sms_inbound_per_segment', field: 'usage' },
  'mms-outbound': { key: 'mms_outbound_per_message', field: 'usage' },
  'mms-inbound': { key: 'mms_inbound_per_message', field: 'usage' },
  'phonenumbers-local': { key: 'number_local_per_month', field: 'count' },
  'phonenumbers-tollfree': { key: 'number_tollfree_per_month', field: 'count' },
  'calls-recordings': { key: 'recording_per_min', field: 'usage' },
  transcriptions: { key: 'transcription_per_min', field: 'usage' },
  'calls-media-stream-minutes': { key: 'media_stream_per_min', field: 'usage' },
  'answering-machine-detection': { key: 'amd_per_call', field: 'count' },
};

/** Categories that sum their children; importing them as well would double count. */
const TWILIO_ROLLUPS = new Set(['calls', 'calls-inbound', 'sms', 'mms', 'phonenumbers', 'recordings', 'totalprice', 'pv', 'calls-sip', 'programmablevoiceconnectivity']);

/** Categories counted elsewhere, or not mapped for a stated reason. */
const TWILIO_NOTES: Record<string, string> = {
  'trunking-origination-local': 'counted in trunking-origination',
  'trunking-origination-mobile': 'counted in trunking-origination',
  'trunking-origination-tollfree': 'counted in trunking-origination',
  lookups: "total of all lookup types; Twilio's line-type category name is unconfirmed, so add lookup_line_type_per_request to usage.json by hand",
};

/** Counted for the month regardless of the export's length (numbers are held, not used). */
const MONTHLY_STOCK: RateKey[] = ['number_local_per_month', 'number_tollfree_per_month'];

export interface ImportResult {
  provider: string;
  quantities: Partial<Record<RateKey, number>>;
  /** Days the export covers, when its records carry dates. */
  days: number | null;
  /** Multiplier applied to scale the export to one month (1 when not scaled). */
  scale: number;
  imported: { category: string; key: RateKey; quantity: number }[];
  skipped: { category: string; reason: string }[];
}

// Parsing ---------------------------------------------------------------

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** Splits one CSV line, honouring double quotes. */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      cells.push(cell);
      cell = '';
    } else cell += ch;
  }
  cells.push(cell);
  return cells.map((c) => c.trim());
}

const header = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');

/** Reads Twilio usage records from the API's JSON (page or array) or a CSV export. */
export function parseUsageRecords(text: string): UsageRecord[] {
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const json = JSON.parse(trimmed);
    const rows: Record<string, unknown>[] = Array.isArray(json) ? json : (json.usage_records ?? json.records ?? []);
    if (!Array.isArray(rows)) throw new Error('Expected a JSON array of usage records or an object with usage_records.');
    return rows.map((r) => ({
      category: String(r.category ?? ''),
      count: toNumber(r.count),
      usage: toNumber(r.usage),
      start: r.start_date ? String(r.start_date) : undefined,
      end: r.end_date ? String(r.end_date) : undefined,
    }));
  }
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) throw new Error('The CSV has no data rows.');
  const columns = splitCsvLine(lines[0]).map(header);
  const at = (...names: string[]) => columns.findIndex((c) => names.includes(c));
  const category = at('category');
  const count = at('count');
  const usage = at('usage');
  const start = at('startdate', 'start');
  const end = at('enddate', 'end');
  if (category < 0 || (count < 0 && usage < 0)) {
    throw new Error('The CSV needs a Category column and a Usage or Count column (Twilio usage records export).');
  }
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    return {
      category: cells[category] ?? '',
      count: count >= 0 ? toNumber(cells[count]) : null,
      usage: usage >= 0 ? toNumber(cells[usage]) : null,
      start: start >= 0 ? cells[start] || undefined : undefined,
      end: end >= 0 ? cells[end] || undefined : undefined,
    };
  });
}

// Mapping ---------------------------------------------------------------

const DAYS_PER_MONTH = 30.4375;

function spanDays(records: UsageRecord[]): number | null {
  const starts = records.map((r) => Date.parse(r.start ?? '')).filter(Number.isFinite);
  const ends = records.map((r) => Date.parse(r.end ?? '')).filter(Number.isFinite);
  if (starts.length === 0 || ends.length === 0) return null;
  // Twilio end dates are inclusive.
  const days = Math.round((Math.max(...ends) - Math.min(...starts)) / 86_400_000) + 1;
  return days > 0 ? days : null;
}

/** Whole months a record covers, at least one (daily records count as one, not a fraction). */
function recordMonths(record: UsageRecord): number {
  const days = spanDays([record]);
  return days === null ? 1 : Math.max(1, Math.round(days / DAYS_PER_MONTH));
}

export function importTwilioUsage(records: UsageRecord[]): ImportResult {
  const days = spanDays(records);
  // Scale only when the export clearly isn't a single month (e.g. a quarter or a week).
  const scale = days !== null && (days < 27 || days > 32) ? DAYS_PER_MONTH / days : 1;
  const sums = new Map<string, number>();
  const recordCounts = new Map<string, number>();
  const skipped = new Map<string, string>();
  for (const record of records) {
    const category = record.category.trim().toLowerCase();
    if (!category) continue;
    const rule = TWILIO_CATEGORIES[category];
    if (!rule) {
      skipped.set(category, TWILIO_NOTES[category] ?? (TWILIO_ROLLUPS.has(category) ? 'total of other categories (counted through its parts)' : 'no matching rate in the comparison'));
      continue;
    }
    const value = record[rule.field] ?? (rule.field === 'usage' ? record.count : record.usage);
    if (value === null) {
      skipped.set(category, `no ${rule.field} value`);
      continue;
    }
    // Numbers held is a stock: a record reports the numbers held over its own period (a day, a month,
    // a quarter as number-months), so bring each record to one month here and average below.
    const held = MONTHLY_STOCK.includes(rule.key) ? value / recordMonths(record) : value;
    sums.set(category, (sums.get(category) ?? 0) + held);
    recordCounts.set(category, (recordCounts.get(category) ?? 0) + 1);
  }
  const quantities: Partial<Record<RateKey, number>> = {};
  const imported: ImportResult['imported'] = [];
  for (const [category, total] of [...sums].sort(([a], [b]) => a.localeCompare(b))) {
    const { key } = TWILIO_CATEGORIES[category];
    const monthly = MONTHLY_STOCK.includes(key) ? total / (recordCounts.get(category) ?? 1) : total * scale;
    const quantity = Math.round(monthly * 100) / 100;
    quantities[key] = (quantities[key] ?? 0) + quantity;
    imported.push({ category, key, quantity });
  }
  return {
    provider: 'twilio',
    quantities,
    days,
    scale,
    imported,
    skipped: [...skipped].map(([category, reason]) => ({ category, reason })).sort((a, b) => a.category.localeCompare(b.category)),
  };
}

export const USAGE_IMPORTERS: Record<string, (records: UsageRecord[]) => ImportResult> = {
  twilio: importTwilioUsage,
};
