import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

export const RATE_KEYS = [
  'voice_outbound_local_per_min',
  'voice_inbound_local_per_min',
  'voice_inbound_tollfree_per_min',
  'sip_trunk_outbound_per_min',
  'sip_trunk_inbound_per_min',
  'sms_outbound_per_segment',
  'sms_inbound_per_segment',
  'mms_outbound_per_message',
  'mms_inbound_per_message',
  'number_local_per_month',
  'number_tollfree_per_month',
  'recording_per_min',
  'transcription_per_min',
  'media_stream_per_min',
  'conference_per_participant_min',
  'amd_per_call',
  'verify_sms_per_verification',
  'lookup_line_type_per_request',
  'ai_agent_per_min',
  'webrtc_client_per_min',
  'whatsapp_per_message',
  'tts_per_1k_chars',
] as const;

export type RateKey = (typeof RATE_KEYS)[number];

/** unit is singular; plural is used for any other quantity (an explicit form: "1,000 characters" can't be pluralized by rule). */
export const RATE_LABELS: Record<RateKey, { label: string; unit: string; plural: string }> = {
  voice_outbound_local_per_min: { label: 'Outbound calls', unit: 'minute', plural: 'minutes' },
  voice_inbound_local_per_min: { label: 'Inbound calls (local)', unit: 'minute', plural: 'minutes' },
  voice_inbound_tollfree_per_min: { label: 'Inbound calls (toll-free)', unit: 'minute', plural: 'minutes' },
  sip_trunk_outbound_per_min: { label: 'SIP trunking outbound', unit: 'minute', plural: 'minutes' },
  sip_trunk_inbound_per_min: { label: 'SIP trunking inbound', unit: 'minute', plural: 'minutes' },
  sms_outbound_per_segment: { label: 'Outbound SMS', unit: 'segment', plural: 'segments' },
  sms_inbound_per_segment: { label: 'Inbound SMS', unit: 'segment', plural: 'segments' },
  mms_outbound_per_message: { label: 'Outbound MMS', unit: 'message', plural: 'messages' },
  mms_inbound_per_message: { label: 'Inbound MMS', unit: 'message', plural: 'messages' },
  number_local_per_month: { label: 'Local numbers', unit: 'number per month', plural: 'numbers per month' },
  number_tollfree_per_month: { label: 'Toll-free numbers', unit: 'number per month', plural: 'numbers per month' },
  recording_per_min: { label: 'Call recording', unit: 'minute', plural: 'minutes' },
  transcription_per_min: { label: 'Transcription', unit: 'minute', plural: 'minutes' },
  media_stream_per_min: { label: 'Media streaming', unit: 'minute', plural: 'minutes' },
  conference_per_participant_min: { label: 'Conferencing', unit: 'participant minute', plural: 'participant minutes' },
  amd_per_call: { label: 'Answering-machine detection', unit: 'call', plural: 'calls' },
  verify_sms_per_verification: { label: 'SMS verification', unit: 'verification', plural: 'verifications' },
  lookup_line_type_per_request: { label: 'Line-type lookup', unit: 'request', plural: 'requests' },
  ai_agent_per_min: { label: 'Voice AI agent', unit: 'minute', plural: 'minutes' },
  webrtc_client_per_min: { label: 'Browser and app calling', unit: 'minute', plural: 'minutes' },
  whatsapp_per_message: { label: 'WhatsApp messages (provider fee)', unit: 'message', plural: 'messages' },
  tts_per_1k_chars: { label: 'Text-to-speech', unit: '1,000 characters', plural: '× 1,000 characters' },
};

/** Which rates matter for each flow type, so the report compares only what the customer uses. */
export const FLOW_RATES: Record<string, RateKey[]> = {
  'platform.numbers': ['number_local_per_month', 'number_tollfree_per_month'],
  'voice.outbound.call': ['voice_outbound_local_per_min', 'amd_per_call'],
  'voice.inbound.ivr': ['voice_inbound_local_per_min'],
  'voice.inbound.forward': ['voice_inbound_local_per_min', 'voice_outbound_local_per_min'],
  'voice.queue': ['voice_inbound_local_per_min'],
  'voice.conference': ['conference_per_participant_min'],
  'voice.recording': ['recording_per_min'],
  'voice.transcription': ['transcription_per_min'],
  'voice.media_stream': ['media_stream_per_min'],
  'voice.ai_agent': ['ai_agent_per_min'],
  'voice.sip_trunking': ['sip_trunk_outbound_per_min', 'sip_trunk_inbound_per_min'],
  'msg.outbound.sms': ['sms_outbound_per_segment', 'mms_outbound_per_message'],
  'msg.inbound.sms': ['sms_inbound_per_segment', 'mms_inbound_per_message'],
  'verify.otp': ['verify_sms_per_verification'],
  'lookup.number': ['lookup_line_type_per_request'],
  'voice.webrtc_client': ['webrtc_client_per_min'],
  'msg.whatsapp': ['whatsapp_per_message'],
  'ai.speech': ['tts_per_1k_chars', 'transcription_per_min'],
};

/**
 * Rates whose vendors bundle different components, so the same per-minute
 * price buys different things. They're compared and totalled, but every
 * figure that uses them carries an asterisk and a footnote saying what each
 * vendor's price covers.
 */
export const BUNDLED_RATES: RateKey[] = ['ai_agent_per_min'];

export const COMPONENTS = ['orchestration', 'speech_to_text', 'text_to_speech', 'llm', 'telephony'] as const;
export type Component = (typeof COMPONENTS)[number];
export const COMPONENT_LABELS: Record<Component, string> = {
  orchestration: 'platform',
  speech_to_text: 'speech-to-text',
  text_to_speech: 'text-to-speech',
  llm: 'LLM',
  telephony: 'telephony',
};

export interface Rate {
  price: number;
  /** For bundled rates: the components the price covers. */
  includes?: Component[];
  source?: string;
  notes?: string;
}

export interface VendorPricing {
  vendor: string;
  currency: string;
  region?: string;
  verified_on?: string;
  sources?: string[];
  rates: Partial<Record<RateKey, Rate>>;
  file: string;
}

export interface PricingBook {
  vendors: Map<string, VendorPricing>;
  problems: string[];
}

export function loadPricing(knowledgeRoot: string): PricingBook {
  const dir = join(knowledgeRoot, 'pricing');
  const vendors = new Map<string, VendorPricing>();
  const problems: string[] = [];
  if (!existsSync(dir)) return { vendors, problems };
  for (const name of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n)).sort()) {
    let doc: unknown;
    try {
      doc = parse(readFileSync(join(dir, name), 'utf8'));
    } catch (error) {
      problems.push(`pricing/${name}: does not parse (${(error as Error).message.split('\n')[0]})`);
      continue;
    }
    if (typeof doc !== 'object' || doc === null) continue;
    const raw = doc as Record<string, unknown>;
    const rates: Partial<Record<RateKey, Rate>> = {};
    for (const [key, value] of Object.entries((raw.rates as Record<string, unknown>) ?? {})) {
      if (!(RATE_KEYS as readonly string[]).includes(key)) {
        problems.push(`pricing/${name}: unknown rate key "${key}"`);
        continue;
      }
      const rate = value as Rate;
      if (typeof rate?.price !== 'number' || !Number.isFinite(rate.price) || rate.price < 0) {
        problems.push(`pricing/${name}: ${key}.price must be a non-negative number`);
        continue;
      }
      if (BUNDLED_RATES.includes(key as RateKey)) {
        const includes = rate.includes;
        if (!Array.isArray(includes) || includes.length === 0 || includes.some((c) => !(COMPONENTS as readonly string[]).includes(c))) {
          problems.push(`pricing/${name}: ${key}.includes must list what the price covers, from ${COMPONENTS.join(', ')}`);
          continue;
        }
      }
      rates[key as RateKey] = rate;
    }
    const vendor = String(raw.vendor ?? name.replace(/\.ya?ml$/, ''));
    vendors.set(vendor, {
      vendor,
      currency: String(raw.currency ?? 'USD'),
      region: raw.region ? String(raw.region) : undefined,
      verified_on: raw.verified_on ? String(raw.verified_on) : undefined,
      sources: Array.isArray(raw.sources) ? raw.sources.map(String) : [],
      rates,
      file: `pricing/${name}`,
    });
  }
  return { vendors, problems };
}

/** Monthly usage per competitor, in the units of each rate key. */
export type Usage = Record<string, Partial<Record<RateKey, number>>>;

export function validateUsage(doc: unknown): { usage: Usage; errors: string[] } {
  const errors: string[] = [];
  const usage: Usage = {};
  const root = (typeof doc === 'object' && doc !== null ? (doc as Record<string, unknown>).usage ?? doc : null) as Record<string, unknown> | null;
  if (!root || typeof root !== 'object') return { usage, errors: ['usage file: expected an object of { "<competitor>": { "<rate key>": <monthly quantity> } }'] };
  for (const [vendor, lines] of Object.entries(root)) {
    if (vendor === 'currency') continue;
    if (typeof lines !== 'object' || lines === null) {
      errors.push(`usage.${vendor}: expected an object of rate keys`);
      continue;
    }
    usage[vendor] = {};
    for (const [key, quantity] of Object.entries(lines)) {
      if (!(RATE_KEYS as readonly string[]).includes(key)) errors.push(`usage.${vendor}.${key}: unknown rate key (see knowledge/pricing/README.md)`);
      else if (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity < 0) errors.push(`usage.${vendor}.${key}: expected a non-negative number`);
      else usage[vendor][key as RateKey] = quantity;
    }
  }
  return { usage, errors };
}

export interface CostLine {
  competitor: string;
  key: RateKey;
  quantity: number;
  competitorRate: number;
  telnyxRate: number;
  competitorCost: number;
  telnyxCost: number;
  /** The vendors' prices cover different components; shown with an asterisk. */
  bundled: boolean;
}

export interface RateComparison {
  competitor: string;
  key: RateKey;
  competitorRate: number;
  telnyxRate: number;
  /** Fraction saved per unit; negative when Telnyx costs more. */
  saving: number;
  bundled: boolean;
}

export interface BundleNote {
  key: RateKey;
  vendor: string;
  includes: Component[];
  excludes: Component[];
}

export interface CostEstimate {
  currency: string;
  /** Present when the customer supplied usage. */
  lines: CostLine[];
  monthlyCompetitor: number;
  monthlyTelnyx: number;
  /** Usage lines that couldn't be priced, with the reason. */
  unpriced: { competitor: string; key: RateKey; reason: string }[];
  /** Per-unit comparisons for the rates relevant to the detected flows. */
  rates: RateComparison[];
  pricedOn: { vendor: string; verified_on?: string; file: string }[];
  /** What each vendor's bundled price covers, for every bundled rate that appears in lines or rates. */
  bundleNotes: BundleNote[];
}

const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;

/**
 * flowIds: the classified flow types, either for all competitors or per competitor. Per competitor keeps a
 * mixed codebase honest: Twilio voice and Vonage SMS don't compare Twilio's SMS prices.
 */
export function estimateCosts(book: PricingBook, competitors: string[], flowIds: string[] | Record<string, string[]>, usage?: Usage): CostEstimate {
  const telnyx = book.vendors.get('telnyx');
  const ratesFor = (flows: string[]) => new Set<RateKey>(flows.flatMap((f) => FLOW_RATES[f] ?? []));
  const shared = Array.isArray(flowIds) ? ratesFor(flowIds) : undefined;
  const rates: RateComparison[] = [];
  const lines: CostLine[] = [];
  const unpriced: CostEstimate['unpriced'] = [];

  for (const competitor of competitors) {
    const theirs = book.vendors.get(competitor);
    const relevant = shared ?? ratesFor((flowIds as Record<string, string[]>)[competitor] ?? []);
    for (const key of RATE_KEYS) {
      const competitorRate = theirs?.rates[key]?.price;
      const telnyxRate = telnyx?.rates[key]?.price;
      if (relevant.has(key) && competitorRate !== undefined && telnyxRate !== undefined) {
        rates.push({ competitor, key, competitorRate, telnyxRate, saving: competitorRate === 0 ? 0 : round((competitorRate - telnyxRate) / competitorRate, 4), bundled: BUNDLED_RATES.includes(key) });
      }
      const quantity = usage?.[competitor]?.[key];
      if (quantity === undefined) continue;
      if (competitorRate === undefined || telnyxRate === undefined) {
        unpriced.push({ competitor, key, reason: competitorRate === undefined ? `no published ${competitor} price` : 'no published Telnyx price' });
        continue;
      }
      lines.push({
        competitor,
        key,
        quantity,
        competitorRate,
        telnyxRate,
        competitorCost: round(quantity * competitorRate),
        telnyxCost: round(quantity * telnyxRate),
        bundled: BUNDLED_RATES.includes(key),
      });
    }
  }
  for (const vendor of Object.keys(usage ?? {})) {
    if (!competitors.includes(vendor)) {
      for (const key of Object.keys(usage![vendor]) as RateKey[]) unpriced.push({ competitor: vendor, key, reason: `${vendor} was not detected in this codebase` });
    }
  }
  const pricedOn = ['telnyx', ...competitors]
    .map((v) => book.vendors.get(v))
    .filter((v): v is VendorPricing => Boolean(v))
    .map((v) => ({ vendor: v.vendor, verified_on: v.verified_on, file: v.file }));
  const bundledKeys = new Set([...lines, ...rates].filter((x) => x.bundled).map((x) => x.key));
  const bundleNotes: BundleNote[] = [];
  for (const key of bundledKeys) {
    const vendors = ['telnyx', ...new Set([...lines, ...rates].filter((x) => x.key === key).map((x) => x.competitor))];
    for (const vendor of vendors) {
      const includes = book.vendors.get(vendor)?.rates[key]?.includes ?? [];
      bundleNotes.push({ key, vendor, includes, excludes: COMPONENTS.filter((c) => !includes.includes(c)) });
    }
  }
  return {
    currency: telnyx?.currency ?? 'USD',
    lines,
    monthlyCompetitor: round(lines.reduce((s, l) => s + l.competitorCost, 0)),
    monthlyTelnyx: round(lines.reduce((s, l) => s + l.telnyxCost, 0)),
    unpriced,
    rates,
    pricedOn,
    bundleNotes,
  };
}
