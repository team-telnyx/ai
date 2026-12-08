import type { ReportFacts, ReportProse } from './model.js';

export const DEFAULT_MODEL = 'zai-org/GLM-5.3-Flash';
export const DEFAULT_ENDPOINT = 'https://api.telnyx.com/v2/ai/chat/completions';

const SYSTEM_PROMPT = `You write the prose sections of a migration report that helps a company move its communications platform to Telnyx. Two audiences read it: executives (cost, risk, effort) and developers (what changes).

You receive FACTS as JSON. Rules:
- Use only the facts given. Never invent prices, savings, percentages, dates, durations, counts or customer names.
- Every number you write must appear in FACTS (you may format money as $1,234.56). If a fact is missing, say less rather than guessing.
- Plain text only: no Markdown, no HTML, no bullet characters.
- Be specific and confident but honest: say "estimated" for costs, and note that costs use list prices.
- Short sentences. No filler such as "In today's fast-paced world".
- If costs.bundleNotes is not empty, voice AI agent prices bundle different components on each platform. Whenever you mention those figures, or a total that includes them, say so; never present them as a like-for-like saving.

Reply with one JSON object and nothing else:
{
  "executive_summary": "3-4 sentences for an executive: what is being migrated, the cost picture, complexity, and the main decision if any.",
  "savings": "2-3 sentences explaining the cost comparison. If costs.hasUsage is false, explain the per-unit price comparison instead.",
  "migration_overview": "2-3 sentences describing what changes technically and which Telnyx products are used.",
  "effort": "2-3 sentences on complexity and what usually takes the most time (number porting, messaging registration).",
  "risks": "1-3 sentences summarising the decisions needed and risks.",
  "next_steps": ["3 to 6 short imperative steps"],
  "developer_notes": "2-3 sentences telling developers how to run the migration with their coding agent using AGENT_PROMPT.md."
}`;

export interface ChatRequest {
  url: string;
  model: string;
  body: Record<string, unknown>;
}

/** The facts as sent: open items only in their shareable form, since the full text can quote the customer's code. */
export function inferenceFacts(facts: ReportFacts): Omit<ReportFacts, 'shareableRisks'> {
  const { shareableRisks, ...rest } = facts;
  return { ...rest, risks: shareableRisks };
}

/** What gets sent: computed facts only. No source code, file contents or credentials. */
export function buildChatRequest(facts: ReportFacts, model = DEFAULT_MODEL, url = DEFAULT_ENDPOINT): ChatRequest {
  return {
    url,
    model,
    body: {
      model,
      temperature: 0.2,
      // GLM-5.3-Flash reasons before answering (about 3,000 tokens for a typical report), so leave room.
      max_tokens: 8000,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `FACTS:\n${JSON.stringify(inferenceFacts(facts), null, 2)}` },
      ],
    },
  };
}

function collectNumbers(value: unknown, into: Set<string>): void {
  if (typeof value === 'number') {
    for (const variant of [value, Math.round(value), Math.abs(value), Number(value.toFixed(2)), Math.round(value * 100)]) {
      into.add(normalizeNumber(String(variant)));
    }
  } else if (typeof value === 'string') {
    for (const match of value.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) into.add(normalizeNumber(match));
  } else if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, into);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) collectNumbers(item, into);
  }
}

function normalizeNumber(text: string): string {
  const n = Number(text.replace(/,/g, ''));
  return Number.isFinite(n) ? String(Number(n.toFixed(4))) : text;
}

/** Numbers in `text` that do not appear anywhere in the facts. Small counts (1 to 6) are allowed for phrasing such as "three steps". */
export function unsupportedNumbers(text: string, facts: ReportFacts | ReturnType<typeof inferenceFacts>): string[] {
  const allowed = new Set<string>();
  collectNumbers(facts, allowed);
  for (let i = 0; i <= 6; i += 1) allowed.add(String(i));
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).filter((n) => !allowed.has(normalizeNumber(n)));
}

function clean(text: string): string {
  return text.replace(/\*\*|__|`/g, '').replace(/^\s*[#>*-]+\s*/gm, '').replace(/\s+/g, ' ').trim();
}

export interface AiResult {
  prose: ReportProse;
  /** Sections where the AI text was rejected and the default kept, with the reason. */
  rejected: string[];
}

const TEXT_FIELDS = ['executive_summary', 'savings', 'migration_overview', 'effort', 'risks', 'developer_notes'] as const;

/** Merges a model reply into the default prose, keeping the default for any section that fails validation. */
export function mergeAiProse(reply: unknown, defaults: ReportProse, facts: ReportFacts): AiResult {
  // Numbers are checked against what the model was sent, not the local-only open item text.
  const sent = inferenceFacts(facts);
  const rejected: string[] = [];
  const prose: ReportProse = { ...defaults, next_steps: [...defaults.next_steps] };
  if (typeof reply !== 'object' || reply === null) {
    return { prose, rejected: ['all sections: the reply was not a JSON object'] };
  }
  const data = reply as Record<string, unknown>;
  for (const field of TEXT_FIELDS) {
    const value = data[field];
    if (typeof value !== 'string' || clean(value).length < 20) {
      rejected.push(`${field}: missing or too short`);
      continue;
    }
    const text = clean(value);
    if (text.length > 1200) {
      rejected.push(`${field}: too long`);
      continue;
    }
    const bad = unsupportedNumbers(text, sent);
    if (bad.length > 0) {
      rejected.push(`${field}: numbers not in the facts (${bad.join(', ')})`);
      continue;
    }
    prose[field] = text;
  }
  const steps = data.next_steps;
  if (Array.isArray(steps) && steps.length >= 3 && steps.length <= 6 && steps.every((s) => typeof s === 'string' && clean(s).length > 3 && s.length <= 200)) {
    const cleaned = steps.map((s) => clean(s as string));
    const bad = cleaned.flatMap((s) => unsupportedNumbers(s, sent));
    if (bad.length > 0) rejected.push(`next_steps: numbers not in the facts (${bad.join(', ')})`);
    else prose.next_steps = cleaned;
  } else {
    rejected.push('next_steps: expected 3 to 6 short strings');
  }
  return { prose, rejected };
}

export type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}>;

export async function requestAiProse(
  facts: ReportFacts,
  defaults: ReportProse,
  options: { apiKey: string; model?: string; url?: string; fetch?: Fetch; timeoutMs?: number },
): Promise<AiResult> {
  const request = buildChatRequest(facts, options.model, options.url);
  const doFetch = options.fetch ?? (globalThis.fetch as unknown as Fetch);
  const response = await doFetch(request.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(request.body),
    signal: AbortSignal.timeout(options.timeoutMs ?? 90_000),
  });
  const text = await response.text();
  if (!response.ok) {
    let detail = text.slice(0, 300);
    try {
      const parsed = JSON.parse(text);
      detail = parsed?.errors?.[0]?.detail ?? parsed?.error?.message ?? detail;
    } catch {
      // keep the raw text
    }
    throw new Error(`Telnyx Inference returned HTTP ${response.status}: ${detail}`);
  }
  let content: string | null;
  let finishReason: string | undefined;
  try {
    const choice = JSON.parse(text).choices[0];
    content = choice.message.content as string | null;
    finishReason = choice.finish_reason;
  } catch {
    throw new Error('Telnyx Inference returned an unexpected response shape.');
  }
  if (!content) {
    throw new Error(
      finishReason === 'length'
        ? 'The model used its whole token budget before answering. Try again, or pick another model with --model.'
        : 'The model returned no text.',
    );
  }
  let reply: unknown;
  try {
    reply = JSON.parse(content.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ''));
  } catch {
    return { prose: defaults, rejected: ['all sections: the model did not return valid JSON'] };
  }
  return mergeAiProse(reply, defaults, facts);
}
