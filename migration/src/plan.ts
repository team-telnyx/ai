import type { FlowsDoc, Location, ParameterValue } from './flows.js';
import {
  mappingsFor,
  normalizeParameterName,
  type ConsoleConfig,
  type Construct,
  type FlowType,
  type Gap,
  type Knowledge,
  type ParameterMapping,
  type TelnyxTarget,
} from './knowledge.js';
import type { Inventory } from './scan.js';
import { compareText } from './order.js';

export interface ParameterRow {
  name: string;
  value: ParameterValue;
  /** Telnyx parameter name; null = no equivalent; undefined = the knowledge base has no entry. */
  telnyx: string | null | undefined;
  notes?: string | null;
  difference?: string | null;
  /** True when the mapping is a value-qualified entry ("Channel=sms / call") that covers the recorded value. */
  matchedValue?: boolean;
}

export interface PlanInstance {
  id: string;
  competitor: string;
  competitorName: string;
  summary: string;
  locations: Location[];
  constructs: string[];
  confidence: string;
  parameters: ParameterRow[];
  /** What the classifier recorded in notes (requirements that aren't parameters). */
  notes?: string;
}

export interface PlanGap extends Gap {
  competitor: string;
}

export interface PlanTask {
  number: number;
  flow: FlowType;
  target?: TelnyxTarget;
  instances: PlanInstance[];
  /** True when the task was added because every migration needs it, not because the classifier recorded it. */
  implicit: boolean;
  gaps: PlanGap[];
  /** Behaviour differences recorded in the knowledge base for this flow, whether or not the code sets the parameter. */
  knownDifferences: (ParameterMapping & { provider: string })[];
  /**
   * The known differences worth flagging even though the code doesn't set the
   * parameter: not already in the parameter table, and (when the classifier
   * recorded constructs) only for constructs this flow actually uses.
   */
  unsetDifferences: (ParameterMapping & { provider: string })[];
  competitorConstructs: (Construct & { competitor: string })[];
}

export type OpenItemKind =
  | 'unclassified'
  | 'unmapped_parameter'
  | 'missing_target'
  | 'missing_mapping'
  | 'blocker_gap'
  | 'low_confidence';

export interface OpenItem {
  kind: OpenItemKind;
  text: string;
  locations?: Location[];
}

/**
 * Open items a person must decide. Parameters the knowledge base doesn't list are developer
 * lookups, not decisions, so they stay out of the executive count.
 */
export function decisionItems(plan: Pick<Plan, 'openItems'>): OpenItem[] {
  return plan.openItems.filter((i) => i.kind !== 'unmapped_parameter');
}

/** Provider parameters with no knowledge-base entry: a developer checks the Telnyx docs for each. */
export function parameterChecks(plan: Pick<Plan, 'openItems'>): OpenItem[] {
  return plan.openItems.filter((i) => i.kind === 'unmapped_parameter');
}

export interface Plan {
  providers: { id: string; name: string }[];
  languages: string[];
  tasks: PlanTask[];
  openItems: OpenItem[];
  consoleConfig: (ConsoleConfig & { provider: string })[];
  knowledgeDates: { file: string; verified_on: string }[];
}

const CATEGORY_ORDER = ['platform', 'voice', 'messaging', 'identity'];
const IMPLICIT_FLOWS = ['platform.auth', 'platform.webhook_security', 'platform.webhook_payload', 'platform.numbers'];

function categoryRank(category: string): number {
  const index = CATEGORY_ORDER.indexOf(category);
  return index === -1 ? CATEGORY_ORDER.length : index;
}

interface ParameterKey {
  /** Normalized full name, e.g. "gatherspeechtimeout" or "customernumber". */
  full: string;
  /** Normalized attribute name without its verb or object prefix, e.g. "speechtimeout". */
  attribute: string;
  /** Normalized verb or object prefix, e.g. "gather", or "" when there is none. */
  owner: string;
  /** Normalized last segment of the owner path: "customparameters" for "start.customParameters.callerId". */
  ownerLast?: string;
  /** Set on wildcard keys ("start.customParameters.*"): the owner path and its last segment. */
  prefixes?: string[];
  /** Set on value-qualified keys ("Channel=sms / call"): the normalized values the entry covers. */
  values?: string[];
}

/**
 * Knowledge files name parameters several ways: "speechTimeout",
 * "Gather@speechTimeout", "customer.number", "endsIn / localVanity", or
 * "assistantId (notes)". This expands one entry into the keys it answers to.
 */
export function parameterKeys(name: string): ParameterKey[] {
  const keys: ParameterKey[] = [];
  let sawAssignment = false;
  let assigned: ParameterKey | undefined;
  // "Conference@muted / beep": later bare attributes belong to the same markup element.
  let markupOwner: { owner: string; ownerLast: string } | undefined;
  const alternatives = name
    .replace(/\([^)]*\)/g, ' ')
    .split(/\s+\/\s+|\s*,\s+|\s+\+\s+/)
    .map((alternative) => alternative.trim())
    .filter(Boolean);
  for (let alternative of alternatives) {
    // "start.customParameters.*": any field under that owner.
    const wildcard = /[.@]\*$/.test(alternative);
    // "warm-transfer-wait-for-operator-to-speak-first-*": a value prefix, kept as a trailing "*".
    const prefixValue = !wildcard && /\*$/.test(alternative);
    alternative = alternative.replace(/[.@]?\*+$/, '').replace(/\*/g, '');
    if (wildcard) {
      // "Service Totp.*": only the dotted path names the owner.
      const path = alternative.split(/\s+/).pop() ?? '';
      const owner = normalizeParameterName(path);
      const last = normalizeParameterName(path.slice(Math.max(path.lastIndexOf('.'), path.lastIndexOf('@')) + 1));
      if (owner) keys.push({ full: owner, attribute: '', owner, ownerLast: last, prefixes: [...new Set([owner, last])] });
      continue;
    }
    // "Channel=sms / call": the words after the first assignment are values, not names.
    let value: string | undefined;
    if (alternative.includes('=')) {
      value = alternative.slice(alternative.indexOf('=') + 1).trim();
      alternative = alternative.slice(0, alternative.indexOf('=')).trim();
      if (sawAssignment) continue;
      sawAssignment = true;
    } else if (sawAssignment && !/[@.]/.test(alternative)) {
      // A qualified name ("connect@eventUrl") after "connect@eventType=synchronous" is another parameter.
      assigned?.values?.push(normalizeValue(alternative, prefixValue));
      continue;
    }
    let owner = '';
    let field = alternative;
    // "Service CodeLength": an object name, a space, then the field.
    const spaced = /^([A-Za-z][\w]*)\s+([A-Za-z][\w.@]*)$/.exec(alternative);
    if (spaced) {
      owner = spaced[1];
      field = spaced[2];
    } else if (/\s/.test(alternative) || !/^[A-Za-z_][\w.@-]*$/.test(alternative)) {
      continue;
    }
    const split = Math.max(field.lastIndexOf('@'), field.lastIndexOf('.'));
    let ownerLast = owner;
    if (split === -1 && !owner && markupOwner) {
      owner = markupOwner.owner;
      ownerLast = markupOwner.ownerLast;
    } else if (split !== -1) {
      const path = field.slice(0, split);
      ownerLast = path.slice(Math.max(path.lastIndexOf('.'), path.lastIndexOf('@')) + 1);
      owner = owner ? `${owner}${path}` : path;
      if (field[split] === '@') markupOwner = { owner, ownerLast };
      field = field.slice(split + 1);
    }
    const key: ParameterKey = {
      full: normalizeParameterName(`${owner}${field}`),
      attribute: normalizeParameterName(field),
      owner: normalizeParameterName(owner),
      ...(ownerLast ? { ownerLast: normalizeParameterName(ownerLast) } : {}),
      // "sipVerb = bye | dial": each alternative is a value.
      ...(value ? { values: value.split(/\s*\|\s*/).map((v, i, all) => normalizeValue(v, prefixValue && i === all.length - 1)).filter(Boolean) } : {}),
    };
    if (value) assigned = key;
    keys.push(key);
  }
  return keys;
}

/**
 * Finds the mapping for a parameter the classifier recorded. Preference order:
 * exact qualified name, then an attribute on a construct this flow uses (so
 * "timeout" on a flow using <Dial> picks Dial@timeout over Gather@timeout),
 * then an exact bare name, then any attribute with that name.
 */
/** A knowledge-base value, normalized: notes in parentheses ("blind-transfer (default)") dropped, a prefix marked with "*". */
function normalizeValue(value: string, prefix: boolean): string {
  const name = normalizeParameterName(value.replace(/\([^)]*\)/g, ''));
  return name && prefix ? `${name}*` : name;
}

/** Whether a recorded (normalized) value is one of an entry's values, or starts with one of its prefixes. */
export function valueMatches(values: string[], recorded: string): boolean {
  return values.some((v) => (v.endsWith('*') ? recorded.startsWith(v.slice(0, -1)) : v === recorded));
}

/** Whether any entry names this parameter with qualifying values ("Fields=caller_name"). */
function hasValueQualifiedEntry(mappings: ParameterMapping[], name: string): boolean {
  const wanted = new Set(parameterKeys(name).map((k) => k.attribute));
  return mappings.some((m) => parameterKeys(m.competitor).some((k) => k.values && wanted.has(k.attribute)));
}

/**
 * Normalized names of the constructs a flow uses: "<Gather>" → "gather", "client.calls.create" → "create".
 * Compound markup counts each tag: "<Dial><Application>" → "dial", "application".
 */
export function constructOwners(constructs: string[]): Set<string> {
  return new Set(
    constructs
      .flatMap((c) => {
        const tags = [...c.matchAll(/<\s*([A-Za-z][\w-]*)/g)].map((m) => m[1]);
        return tags.length > 0 ? tags : [c.replace(/\(.*$/, '').split('.').at(-1) ?? c];
      })
      .map(normalizeParameterName)
      .filter(Boolean),
  );
}

/**
 * With strict, an entry qualified only for other values is skipped instead of used as a fallback.
 * The knowledge base writes values loosely ("warm-transfer-*", "(v1)"), so only one value of a
 * multi-value parameter is strict: there the fallback would present another value's translation.
 */
function findParameter(mappings: ParameterMapping[], name: string, constructs: string[], value?: unknown, strict = false): ParameterMapping | undefined {
  const wanted = parameterKeys(name);
  if (wanted.length === 0) return undefined;
  const owners = constructOwners(constructs);
  // Value-qualified entries ("Channel=sms / call" vs "Channel=email / sna"): one covering the recorded
  // value first, then entries with no values, then entries for other values.
  const recorded = typeof value === 'string' ? normalizeParameterName(value) : undefined;
  // Only the key naming this parameter counts: "SendAt + ScheduleType=fixed" qualifies ScheduleType, not SendAt.
  const attributes = new Set(wanted.map((k) => k.attribute));
  const rank = (keys: ParameterKey[]) => {
    const valued = keys.filter((k) => k.values && attributes.has(k.attribute));
    if (valued.length === 0 || recorded === undefined) return 1;
    return valued.some((k) => valueMatches(k.values!, recorded)) ? 0 : 2;
  };
  const keyed = mappings
    .map((mapping, index) => ({ mapping, index, keys: parameterKeys(mapping.competitor) }))
    .map((entry) => ({ ...entry, rank: rank(entry.keys) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index);
  const matches = (test: (have: ParameterKey, want: ParameterKey) => boolean) =>
    keyed.find(({ keys, rank }) => (!strict || rank < 2) && keys.some((have) => wanted.some((want) => test(have, want))))?.mapping;
  return (
    // A qualified name ("Dial@trim") matches its own entry first.
    matches((have, want) => want.owner !== '' && have.full === want.full) ??
    // Wildcards match the whole owner path, or its last segment ("customParameters.x" for "start.customParameters.*").
    matches((have, want) => have.prefixes !== undefined && want.owner !== '' && (want.owner === have.owner || want.ownerLast === have.ownerLast)) ??
    // A bare name ("trim") takes the entry of a construct the flow uses (Dial@trim for a <Dial> flow)
    // before a bare entry written for another API (the Calls API's Trim).
    matches((have, want) => have.attribute === want.attribute && have.owner !== '' && owners.has(have.owner) && (want.owner === '' || want.owner === have.owner)) ??
    matches((have, want) => have.full === want.full) ??
    matches((have, want) => have.attribute === want.attribute && (want.owner === '' || have.owner === want.owner))
  );
}

/**
 * Whether a gap is evidenced by what the classifier recorded. A gap naming
 * markup elements ("<Dial><Client>") applies only when the flow uses all of
 * them (or all of any one alternative, in "<Dial><Application> and <Dial><WhatsApp>"); otherwise a construct or parameter of the flow must appear in the
 * gap's description. Unproven gaps still reach the agent prompt, but don't
 * become decisions for the customer.
 */
function gapApplies(gap: Gap, instances: PlanInstance[]): boolean {
  if (instances.length === 0) return false;
  const feature = gap.feature;
  // Explicit evidence: a recorded parameter named by an evidence entry, with one of its values when it lists any.
  const evidence = (gap.evidence ?? []).flatMap((entry) => parameterKeys(entry));
  const proves = (p: ParameterRow) => {
    const recorded = typeof p.value === 'string' || typeof p.value === 'number' || typeof p.value === 'boolean' ? normalizeParameterName(String(p.value)) : undefined;
    return parameterKeys(p.name).some((have) => evidence.some((want) =>
      have.attribute === want.attribute && (have.owner === '' || have.owner === want.owner) &&
      (!want.values || (recorded !== undefined && valueMatches(want.values, recorded)))));
  };
  if (evidence.length > 0 && instances.some((i) => i.parameters.some(proves))) return true;
  const used = constructOwners(instances.flatMap((i) => i.constructs));
  // "<Dial><Application> and <Dial><WhatsApp>" lists alternatives: the gap applies when the flow uses every tag of any one.
  const tagsOf = (text: string) => [...text.matchAll(/<\s*([A-Za-z][\w-]*)/g)].map((m) => normalizeParameterName(m[1]));
  const alternatives = feature.split(/\s+(?:and|or)\s+|,\s*/).map(tagsOf).filter((tags) => tags.length > 0);
  if (alternatives.length > 0) return alternatives.some((tags) => tags.every((tag) => used.has(tag)));
  const words = new Set(feature.split(/[^A-Za-z0-9_]+/).map(normalizeParameterName).filter((w) => w.length > 2));
  const squashed = normalizeParameterName(feature);
  // A parameter is evidence only when its mapping isn't a supported value ("channel: sms" doesn't
  // prove the email/TOTP/Push gap; "channel: email" does). When the row has no Telnyx equivalent,
  // its selected values count too, so "fields: sim_swap" proves the "SIM swap, ..." gap that the
  // name "fields" alone never names (a supported "channel: sms" must not prove "Binary / flash SMS").
  const valueTokens = (value: ParameterValue) =>
    (Array.isArray(value) ? value : [value])
      .filter((v): v is string => typeof v === 'string')
      .flatMap((v) => v.split(','))
      .map(normalizeParameterName);
  const params = instances.flatMap((i) =>
    i.parameters
      .filter((p) => !(p.telnyx && p.matchedValue))
      .flatMap((p) => [...parameterKeys(p.name).map((k) => k.attribute), ...(p.telnyx === null ? valueTokens(p.value) : [])]),
  );
  return [...used, ...params].some((token) => (token.length > 2 && words.has(token)) || (token.length > 5 && squashed.includes(token)));
}

/**
 * A competitor's parameter mappings filed under other areas, kept only when the flow itself uses the
 * construct that owns them (an SMS flow whose code uses <Dial> may take Dial@timeout; a bare "timeout" may not).
 */
function crossAreaParameters(knowledge: Knowledge, competitor: string, flow: string, constructs: string[]): ParameterMapping[] {
  const entry = knowledge.competitorById.get(competitor);
  if (!entry) return [];
  const area = flow.split('.')[0];
  const owners = constructOwners(constructs);
  return entry.products
    .flatMap((product) => product.mappings ?? [])
    .filter((m) => !['platform', area].includes(m.flow.split('.')[0]))
    .flatMap((m) => m.parameters ?? [])
    .filter((p) => parameterKeys(p.competitor).some((k) => k.owner !== '' && owners.has(k.owner)));
}

/** A competitor's parameter mappings filed under other flows, e.g. Dial@record when the flow is voice.recording. */
function otherFlowParameters(knowledge: Knowledge, competitor: string, flow: string): ParameterMapping[] {
  const entry = knowledge.competitorById.get(competitor);
  if (!entry) return [];
  // Same area first (msg.status falls back to msg.outbound.sms), then platform.* (auth, webhooks). Other
  // areas are left out: generic names (timeout, url, method) would match an unrelated product silently
  // instead of surfacing as unmapped.
  const area = flow.split('.')[0];
  const others = entry.products.flatMap((product) => (product.mappings ?? []).filter((m) => m.flow !== flow));
  const inArea = (m: { flow: string }, a: string) => m.flow.split('.')[0] === a;
  return [...others.filter((m) => inArea(m, area)), ...(area === 'platform' ? [] : others.filter((m) => inArea(m, 'platform')))].flatMap(
    (m) => m.parameters ?? [],
  );
}

function formatLocation(location: Location): string {
  if (location.start_line && location.end_line) return `${location.path}:${location.start_line}-${location.end_line}`;
  if (location.start_line) return `${location.path}:${location.start_line}`;
  return location.path;
}

export { formatLocation };

export interface PlanOptions {
  /** Reads a repo file by its flows.json path; lets the plan check which fields the code actually reads. */
  readSource?: (path: string) => string | undefined;
}

/** Splits code into identifiers normalized like parameter names: "msg.media.timestamp" → media, timestamp; "stream_id" → streamid. */
function identifierWords(text: string): Set<string> {
  return new Set((text.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []).map(normalizeParameterName));
}

export function buildPlan(flowsDoc: FlowsDoc, knowledge: Knowledge, inventory?: Inventory, options: PlanOptions = {}): Plan {
  const sourceWords = new Map<string, Set<string>>();
  const wordsOf = (path: string): Set<string> => {
    let words = sourceWords.get(path);
    if (!words) {
      words = identifierWords(options.readSource?.(path) ?? '');
      sourceWords.set(path, words);
    }
    return words;
  };
  const competitorName = (id: string) => knowledge.competitorById.get(id)?.detection.display_name ?? id;
  const providerIds = new Set<string>([
    ...flowsDoc.flows.map((f) => f.competitor),
    ...(flowsDoc.unclassified ?? []).map((u) => u.competitor),
    ...(inventory?.providers.map((p) => p.competitor) ?? []),
  ]);
  const providers = [...providerIds].sort().map((id) => ({ id, name: competitorName(id) }));
  const openItems: OpenItem[] = [];
  const unmapped = new Map<string, { competitor: string; name: string; values: Set<string>; flows: string[]; locations: Location[] }>();

  const byFlow = new Map<string, PlanInstance[]>();
  for (const instance of flowsDoc.flows) {
    const mappings = mappingsFor(knowledge, instance.competitor, instance.flow);
    const parameterMappings = mappings.flatMap((m) => m.parameters ?? []);
    const pools = [
      parameterMappings,
      otherFlowParameters(knowledge, instance.competitor, instance.flow),
      crossAreaParameters(knowledge, instance.competitor, instance.flow, instance.constructs ?? []),
    ];
    const parameters: ParameterRow[] = Object.entries(instance.parameters ?? {})
      .sort(([a], [b]) => compareText(a, b))
      // "fields: 'line_type_intelligence,caller_name'" selects several value-qualified entries: one row each.
      .flatMap(([name, value]): [string, ParameterValue, boolean][] => {
        const list = Array.isArray(value) && value.every((v) => typeof v === 'string') ? (value as string[])
          : typeof value === 'string' && value.includes(',') ? value.split(',') : undefined;
        if (!list || !hasValueQualifiedEntry(pools.flat(), name)) return [[name, value, false]];
        return [...new Set(list.map((v) => v.trim()).filter(Boolean))].map((v) => [name, v, true]);
      })
      .map(([name, value, split]) => {
        const mapping = pools.reduce<ParameterMapping | undefined>((found, pool) => found ?? findParameter(pool, name, instance.constructs ?? [], value, split), undefined);
        if (!mapping) {
          // One item per provider parameter, however many flows use it.
          const key = `${instance.competitor}|${name}`;
          const entry = unmapped.get(key) ?? { competitor: instance.competitor, name, values: new Set<string>(), flows: [], locations: [] };
          if (value !== null && value !== undefined) entry.values.add(JSON.stringify(value));
          entry.flows.push(`${instance.id} (\`${instance.flow}\`)`);
          entry.locations.push(...instance.locations);
          unmapped.set(key, entry);
        }
        const recorded = typeof value === 'string' ? normalizeParameterName(value) : undefined;
        const matchedValue = mapping !== undefined && recorded !== undefined &&
          parameterKeys(mapping.competitor).some((k) => k.values !== undefined && valueMatches(k.values, recorded));
        return {
          name,
          value,
          telnyx: mapping ? mapping.telnyx : undefined,
          notes: mapping?.notes ?? null,
          difference: mapping?.difference ?? null,
          ...(matchedValue ? { matchedValue } : {}),
        };
      });
    // Platform tasks are in every plan anyway, so a shaky platform classification needs no decision.
    if (instance.confidence === 'low' && !instance.flow.startsWith('platform.')) {
      openItems.push({
        kind: 'low_confidence',
        text: `Flow ${instance.id} was classified as \`${instance.flow}\` with low confidence: "${instance.summary}". Confirm what it does before migrating it.`,
        locations: instance.locations,
      });
    }
    const list = byFlow.get(instance.flow) ?? [];
    list.push({
      id: instance.id,
      competitor: instance.competitor,
      competitorName: competitorName(instance.competitor),
      summary: instance.summary,
      locations: instance.locations,
      constructs: instance.constructs ?? [],
      confidence: instance.confidence,
      parameters,
      ...(instance.notes?.trim() ? { notes: instance.notes.trim() } : {}),
    });
    byFlow.set(instance.flow, list);
  }

  if (providers.length > 0) {
    for (const id of IMPLICIT_FLOWS) {
      if (knowledge.flowById.has(id) && !byFlow.has(id)) byFlow.set(id, []);
    }
  }

  const flowOrder = new Map(knowledge.flows.map((f, i) => [f.id, i]));
  const orderedFlowIds = [...byFlow.keys()].sort((a, b) => {
    const fa = knowledge.flowById.get(a)!;
    const fb = knowledge.flowById.get(b)!;
    return categoryRank(fa.category) - categoryRank(fb.category) || flowOrder.get(a)! - flowOrder.get(b)!;
  });

  const tasks: PlanTask[] = orderedFlowIds.map((flowId, index) => {
    const flow = knowledge.flowById.get(flowId)!;
    const instances = byFlow.get(flowId)!;
    const target = knowledge.telnyx.get(flowId);
    const competitorsInTask = instances.length > 0
      ? [...new Set(instances.map((i) => i.competitor))].sort()
      : providers.map((p) => p.id);
    if (!target) {
      openItems.push({
        kind: 'missing_target',
        text: `The knowledge base has no Telnyx target for \`${flowId}\` yet. Use the Telnyx docs and skills directly for this flow.`,
      });
    }
    const gaps: PlanGap[] = [];
    const knownDifferences: (ParameterMapping & { provider: string })[] = [];
    const competitorConstructs: (Construct & { competitor: string })[] = [];
    for (const competitor of competitorsInTask) {
      const mappings = mappingsFor(knowledge, competitor, flowId);
      if (mappings.length === 0 && instances.length > 0) {
        openItems.push({
          kind: 'missing_mapping',
          text: `The knowledge base has no ${competitorName(competitor)} mapping for \`${flowId}\` yet, so parameter differences for this flow are unchecked.`,
        });
      }
      for (const mapping of mappings) {
        for (const gap of mapping.gaps ?? []) {
          gaps.push({ ...gap, competitor });
          if (gap.severity === 'blocker' && gapApplies(gap, instances.filter((i) => i.competitor === competitor))) {
            openItems.push({
              kind: 'blocker_gap',
              text: `${competitorName(competitor)} feature "${gap.feature}" (\`${flowId}\`) has no direct Telnyx equivalent.${gap.workaround ? ` Suggested workaround: ${gap.workaround}` : ''} Confirm whether this codebase relies on it.`,
            });
          }
        }
        for (const parameter of mapping.parameters ?? []) {
          if (parameter.difference) knownDifferences.push({ ...parameter, provider: competitor });
        }
        for (const construct of mapping.constructs ?? []) competitorConstructs.push({ ...construct, competitor });
      }
    }
    const usedOwners = constructOwners(instances.flatMap((i) => i.constructs));
    // Words in this flow's own files: a field the code reads (msg.media.timestamp) is evidence even
    // when the classifier named the construct differently ("Media Streams WebSocket messages").
    const flowWords = new Set(instances.flatMap((i) => i.locations.flatMap((l) => [...wordsOf(l.path)])));
    const inCode = (k: ParameterKey) =>
      k.attribute.length >= 4 && flowWords.has(k.attribute) && (k.owner === '' || flowWords.has(k.ownerLast ?? k.owner));
    const setKeys = instances.flatMap((i) => i.parameters.flatMap((p) => parameterKeys(p.name).map((key) => ({ key, provider: i.competitor }))));
    const seenDifferences = new Set<string>();
    const unsetDifferences = knownDifferences.filter((difference) => {
      const keys = parameterKeys(difference.competitor);
      // Number@statusCallbackEvent being set says nothing about Sip@statusCallbackEvent; a bare name may mean either.
      const covered = (have: ParameterKey) => setKeys.some(({ key: want, provider }) =>
        provider === difference.provider && have.attribute === want.attribute && (want.owner === '' || have.owner === '' || want.owner === have.owner));
      if (keys.some(covered)) return false;
      if (usedOwners.size > 0 && keys.length > 0 && !keys.some((k) => k.owner === '' || usedOwners.has(k.owner) || inCode(k))) return false;
      const signature = `${difference.provider}|${difference.competitor}|${difference.difference}`;
      if (seenDifferences.has(signature)) return false;
      seenDifferences.add(signature);
      return true;
    });
    return {
      number: index + 1,
      flow,
      target,
      instances,
      implicit: instances.length === 0,
      gaps,
      knownDifferences,
      unsetDifferences,
      competitorConstructs,
    };
  });

  for (const item of flowsDoc.unclassified ?? []) {
    openItems.push({
      kind: 'unclassified',
      text: `${competitorName(item.competitor)} usage that matches no known flow type: ${item.description}`,
      locations: item.locations,
    });
  }

  const consoleConfig = (inventory?.providers ?? []).flatMap((p) =>
    p.console_config.map((c) => ({ ...c, provider: p.display_name })),
  );

  const languages = [...new Set((inventory?.files ?? []).map((f) => f.language))]
    .filter((l) => ['javascript', 'python', 'ruby', 'java', 'kotlin', 'go', 'csharp', 'php', 'swift', 'objc', 'dart'].includes(l))
    .sort();

  const knowledgeDates: { file: string; verified_on: string }[] = [];
  for (const provider of providers) {
    const entry = knowledge.competitorById.get(provider.id);
    if (!entry) continue;
    if (entry.detection.verified_on) knowledgeDates.push({ file: `competitors/${provider.id}/detection.yaml`, verified_on: String(entry.detection.verified_on) });
    for (const product of entry.products) {
      if (product.verified_on) knowledgeDates.push({ file: product.file, verified_on: String(product.verified_on) });
    }
  }

  for (const entry of unmapped.values()) {
    const values = [...entry.values];
    const shown = values.length === 0 ? 'value computed at runtime' : `value${values.length > 1 ? 's' : ''} ${values.slice(0, 3).join(', ')}${values.length > 3 ? ', …' : ''}`;
    const flows = entry.flows.length === 1 ? `flow ${entry.flows[0]}` : `flows ${entry.flows.join(', ')}`;
    const seen = new Set<string>();
    openItems.push({
      kind: 'unmapped_parameter',
      text: `${competitorName(entry.competitor)} parameter \`${entry.name}\` (${shown}) in ${flows} has no entry in the knowledge base. Check the Telnyx docs for an equivalent before migrating it.`,
      locations: entry.locations.filter((l) => {
        const k = `${l.path}:${l.start_line ?? ''}-${l.end_line ?? ''}`;
        return seen.has(k) ? false : (seen.add(k), true);
      }),
    });
  }

  const kindOrder: OpenItemKind[] = ['blocker_gap', 'unclassified', 'low_confidence', 'unmapped_parameter', 'missing_mapping', 'missing_target'];
  const dedupedOpenItems = [...new Map(openItems.map((item) => [`${item.kind}|${item.text}`, item])).values()]
    .sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind));

  return { providers, languages, tasks, openItems: dedupedOpenItems, consoleConfig, knowledgeDates };
}
