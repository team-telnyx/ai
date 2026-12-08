import { decisionItems, parameterChecks, type Plan } from '../plan.js';
import { COMPONENT_LABELS, RATE_LABELS, type BundleNote, type CostEstimate } from '../pricing.js';

export type Complexity = 'Low' | 'Medium' | 'High';

/**
 * Everything the report states as fact. Code computes all of it; the optional
 * AI pass receives it as input and may only write prose about it.
 */
export interface ReportFacts {
  providers: string[];
  flowCount: number;
  flowTypes: { id: string; name: string; providers: string[]; telnyxProduct: string; count: number }[];
  taskCount: number;
  /** Items a person must decide (blockers, unclassified and low-confidence flows, missing knowledge). */
  openItemCount: number;
  /** Provider parameters with no knowledge-base entry: developer lookups, not decisions. */
  parameterCheckCount: number;
  blockerCount: number;
  complexity: Complexity;
  complexityScore: number;
  setupSteps: string[];
  /** Decisions in full, plus a count of parameters to check, for the local report. They can quote the customer's code, so they are never sent anywhere. */
  risks: string[];
  /** Open items reduced to knowledge-base text and counts: the only form of them the AI pass receives. */
  shareableRisks: string[];
  costs: {
    currency: string;
    hasUsage: boolean;
    monthlyCurrent: number;
    monthlyTelnyx: number;
    monthlySavings: number;
    annualSavings: number;
    savingsPercent: number;
    lines: { label: string; provider: string; quantity: number; unit: string; units: string; current: number; telnyx: number; bundled: boolean }[];
    rates: { label: string; provider: string; unit: string; current: number; telnyx: number; savingPercent: number; bundled: boolean }[];
    /** True when totals include bundled rates (voice AI), which carry a caveat. */
    totalsIncludeBundled: boolean;
    /** One sentence per vendor on what its bundled price covers; rendered as the asterisk footnote. */
    bundleNotes: string[];
    unpriced: string[];
    pricedOn: { vendor: string; verified_on?: string }[];
  };
}

/** The prose sections of the report. Defaults come from defaultProse; the AI pass may replace them. */
export interface ReportProse {
  executive_summary: string;
  savings: string;
  migration_overview: string;
  effort: string;
  risks: string;
  next_steps: string[];
  developer_notes: string;
}

const FLOW_WEIGHT: Record<string, number> = {
  platform: 1,
  messaging: 1,
  identity: 1,
  voice: 2,
};

/** A relative complexity score, deliberately not hours: we don't know the customer's team or codebase well enough to promise time. */
export function scoreComplexity(plan: Plan): { score: number; level: Complexity } {
  let score = 0;
  for (const task of plan.tasks) {
    const base = task.flow.id === 'voice.ai_agent' || task.flow.id === 'voice.sip_trunking' ? 3 : FLOW_WEIGHT[task.flow.category] ?? 2;
    score += task.implicit ? 1 : base * Math.max(1, task.instances.length);
  }
  for (const item of plan.openItems) {
    if (item.kind === 'blocker_gap') score += 3;
    else if (item.kind === 'unclassified' || item.kind === 'low_confidence') score += 1;
  }
  return { score, level: score < 12 ? 'Low' : score < 24 ? 'Medium' : 'High' };
}

const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;

function joinWords(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** "Vapi: platform fee only; excludes speech-to-text, text-to-speech, LLM and telephony." */
export function bundleSentences(notes: BundleNote[], name: (id: string) => string): string[] {
  return notes.map((note) => {
    const vendor = note.vendor === 'telnyx' ? 'Telnyx' : name(note.vendor);
    const covered = note.includes.length === 1 && note.includes[0] === 'orchestration'
      ? 'platform fee only'
      : `covers ${joinWords(note.includes.map((c) => COMPONENT_LABELS[c]))}`;
    const excluded = note.excludes.length > 0 ? `; excludes ${joinWords(note.excludes.map((c) => COMPONENT_LABELS[c]))}, billed separately` : '';
    return `${vendor} ${RATE_LABELS[note.key].label} price: ${covered}${excluded}.`;
  });
}

/** "TeXML recording (<Record>, <Dial record=...>) with ..." → "TeXML recording": readers need the product, not the API detail. */
export function shortProduct(product: string | undefined): string {
  if (!product) return 'To be confirmed';
  const short = product.split(/\s+\(|\s+with\s+|;|:/)[0].trim();
  return short.length > 60 ? `${short.slice(0, 57).trimEnd()}…` : short || product;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Open items without anything taken from the customer's code. Blocker gaps and missing knowledge come
 * from the knowledge base and are kept; items that quote parameter values, classifier summaries or
 * descriptions are reduced to counts.
 */
export function shareableRisks(plan: Plan): string[] {
  const count = (kind: string) => plan.openItems.filter((i) => i.kind === kind).length;
  const risks = plan.openItems
    .filter((i) => i.kind === 'blocker_gap' || i.kind === 'missing_target' || i.kind === 'missing_mapping')
    .map((i) => i.text);
  const unclassified = count('unclassified');
  const lowConfidence = count('low_confidence');
  const unmapped = count('unmapped_parameter');
  if (unclassified > 0) risks.push(`${plural(unclassified, 'use of a provider matches', 'uses of a provider match')} no known flow type and need a person to decide how to migrate them.`);
  if (lowConfidence > 0) risks.push(`${plural(lowConfidence, 'flow was', 'flows were')} classified with low confidence and need a person to confirm what they do.`);
  risks.push(...parameterCheckLine(unmapped));
  return risks;
}

function parameterCheckLine(unmapped: number): string[] {
  return unmapped > 0 ? [`${plural(unmapped, 'provider parameter has', 'provider parameters have')} no entry in the knowledge base yet; developers check the Telnyx docs for an equivalent (listed in MIGRATION_GUIDE.md).`] : [];
}

export function buildFacts(plan: Plan, costs: CostEstimate): ReportFacts {
  const complexity = scoreComplexity(plan);
  // Authentication and webhook plumbing is real work, but it isn't a "communications flow" to a reader.
  const realTasks = plan.tasks.filter((t) => !t.implicit && t.flow.category !== 'platform');
  const name = (id: string) => plan.providers.find((p) => p.id === id)?.name ?? id;
  const monthlySavings = round(costs.monthlyCompetitor - costs.monthlyTelnyx);
  const setupSteps = new Set<string>();
  for (const task of realTasks) {
    for (const step of task.target?.setup_steps ?? []) if (step.length <= 110) setupSteps.add(step);
  }
  return {
    providers: plan.providers.map((p) => p.name),
    flowCount: realTasks.reduce((sum, t) => sum + t.instances.length, 0),
    flowTypes: realTasks.map((t) => ({
      id: t.flow.id,
      name: t.flow.name,
      providers: [...new Set(t.instances.map((i) => i.competitorName))],
      telnyxProduct: shortProduct(t.target?.recommended.product),
      count: t.instances.length,
    })),
    taskCount: plan.tasks.length,
    openItemCount: decisionItems(plan).length,
    parameterCheckCount: parameterChecks(plan).length,
    blockerCount: plan.openItems.filter((i) => i.kind === 'blocker_gap').length,
    complexity: complexity.level,
    complexityScore: complexity.score,
    setupSteps: [...setupSteps],
    risks: [...decisionItems(plan).map((i) => i.text), ...parameterCheckLine(parameterChecks(plan).length)],
    shareableRisks: shareableRisks(plan),
    costs: {
      currency: costs.currency,
      hasUsage: costs.lines.length > 0,
      monthlyCurrent: costs.monthlyCompetitor,
      monthlyTelnyx: costs.monthlyTelnyx,
      monthlySavings,
      annualSavings: round(monthlySavings * 12),
      savingsPercent: costs.monthlyCompetitor > 0 ? Math.round((monthlySavings / costs.monthlyCompetitor) * 100) : 0,
      lines: costs.lines.map((l) => ({
        label: RATE_LABELS[l.key].label,
        provider: name(l.competitor),
        quantity: l.quantity,
        unit: RATE_LABELS[l.key].unit,
        units: RATE_LABELS[l.key].plural,
        current: l.competitorCost,
        telnyx: l.telnyxCost,
        bundled: l.bundled,
      })),
      rates: costs.rates.map((r) => ({
        label: RATE_LABELS[r.key].label,
        provider: name(r.competitor),
        unit: RATE_LABELS[r.key].unit,
        current: r.competitorRate,
        telnyx: r.telnyxRate,
        savingPercent: Math.round(r.saving * 100),
        bundled: r.bundled,
      })),
      totalsIncludeBundled: costs.lines.some((l) => l.bundled),
      bundleNotes: bundleSentences(costs.bundleNotes, name),
      unpriced: costs.unpriced.map((u) => `${RATE_LABELS[u.key].label} (${name(u.competitor)}): ${u.reason}`),
      pricedOn: costs.pricedOn.map((p) => ({ vendor: p.vendor, verified_on: p.verified_on })),
    },
  };
}

export function money(amount: number, currency: string, unitPrice = false): string {
  const digits = unitPrice ? (amount < 0.01 ? 4 : amount < 1 ? 3 : 2) : amount >= 1000 ? 0 : 2;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

export function defaultProse(facts: ReportFacts): ReportProse {
  const from = list(facts.providers) || 'your current provider';
  const c = facts.costs;
  const products = [...new Set(facts.flowTypes.map((f) => f.telnyxProduct))];
  const savings = c.hasUsage
    ? c.monthlySavings > 0
      ? `At your current volumes, the same usage costs ${money(c.monthlyTelnyx, c.currency)} a month on Telnyx instead of ${money(c.monthlyCurrent, c.currency)} on ${from}: ${money(c.monthlySavings, c.currency)} a month (${c.savingsPercent}%), or ${money(c.annualSavings, c.currency)} a year, at published list prices.`
      : `At your current volumes and published list prices, Telnyx costs ${money(c.monthlyTelnyx, c.currency)} a month against ${money(c.monthlyCurrent, c.currency)} on ${from}. Talk to Telnyx about volume pricing.`
    : c.rates.length > 0
      ? `The table compares published per-unit prices for the services this codebase uses. Add your monthly volumes with --usage to see a total.`
      : 'Add your monthly volumes with --usage to see a cost comparison.';
  const bundledNote = c.bundleNotes.length > 0
    ? ' Voice AI agent prices are marked with an asterisk: each platform bundles different components into its per-minute price, as noted under the table.'
    : '';
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  return {
    executive_summary:
      `This codebase uses ${from} for ${plural(facts.flowCount, 'communications flow')} across ${plural(facts.flowTypes.length, 'type')}. ` +
      `Every one has a Telnyx equivalent${facts.blockerCount > 0 ? `, apart from ${plural(facts.blockerCount, 'feature')} that need a decision` : ''}, and the migration is rated ${facts.complexity.toLowerCase()} complexity. ` +
      (c.hasUsage && c.monthlySavings > 0 ? `At current volumes it would save about ${money(c.annualSavings, c.currency)} a year at list prices${c.totalsIncludeBundled ? ', a figure that includes voice AI prices bundling different components (see the cost notes)' : ''}.` : 'Your own coding agent can carry out the code changes from the generated plan.'),
    savings: savings + bundledNote,
    migration_overview: `The code changes map onto ${list(products)}. Your coding agent follows AGENT_PROMPT.md task by task; platform changes (authentication and webhooks) come first, then each flow.`,
    effort: `Complexity is rated ${facts.complexity.toLowerCase()}, based on the number and kind of flows${facts.openItemCount > 0 ? ` and ${plural(facts.openItemCount, 'open item')}` : ''}. Most time usually goes to ${facts.flowTypes.some((f) => f.id.startsWith('msg.')) ? 'number porting and messaging registration, which run' : 'number porting, which runs'} in parallel with the code changes.`,
    risks:
      facts.openItemCount === 0
        ? 'Nothing needs a decision before work starts.'
        : `${plural(facts.openItemCount, 'item')} need${facts.openItemCount === 1 ? 's' : ''} a decision${facts.blockerCount > 0 ? `, including ${plural(facts.blockerCount, 'feature')} with no direct Telnyx equivalent` : ''}. Each is listed below with a suggested workaround where one exists.`,
    next_steps: [
      'Create a Telnyx account and API key.',
      facts.flowTypes.some((f) => f.id.startsWith('msg.')) ? 'Start number porting and messaging registration early; they take the longest.' : 'Start number porting early; it takes the longest.',
      'Have your coding agent follow AGENT_PROMPT.md on a branch.',
      'Test with Telnyx test numbers, then move traffic gradually.',
    ],
    developer_notes: 'Run your coding agent against AGENT_PROMPT.md in the telnyx-migration folder. It lists the files to change, the Telnyx pattern for each flow, parameter mappings, and how to verify each change.',
  };
}
