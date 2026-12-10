import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

export interface FlowParameter {
  name: string;
  description: string;
}

export interface FlowType {
  id: string;
  name: string;
  category: string;
  description: string;
  signals: string[];
  parameters: FlowParameter[];
  acceptance_criteria: string[];
  verification: string[];
}

export interface MarkupDetection {
  name: string;
  file_patterns?: string[];
  content_patterns: string[];
}

export interface ConsoleConfig {
  name: string;
  flow_hint?: string;
  export?: string;
  docs?: string;
}

export interface Detection {
  competitor: string;
  display_name: string;
  docs?: string;
  verified_on?: string;
  packages?: Record<string, string[]>;
  imports?: Record<string, string[]>;
  api_hosts?: string[];
  env_vars?: string[];
  markup?: MarkupDetection[];
  webhook_headers?: string[];
  /**
   * Case-insensitive patterns for code that names the provider without importing
   * its SDK (wrappers, handlers, settings). Weak evidence: only reported for
   * providers that also have strong signals. Default: the id as a word.
   */
  mentions?: string[];
  console_config?: ConsoleConfig[];
}

export interface Construct {
  kind: string;
  name: string;
  docs?: string;
  example?: { language: string; code: string };
}

export interface ParameterMapping {
  competitor: string;
  telnyx: string | null;
  notes?: string | null;
  difference?: string | null;
}

export interface Gap {
  feature: string;
  severity: 'blocker' | 'workaround' | 'cosmetic' | string;
  workaround?: string | null;
  /**
   * Parameters that prove the gap applies, in the parameter-entry syntax ("compliancePlan.hipaaEnabled=true").
   * For gaps whose wording names no construct or parameter the classifier records.
   */
  evidence?: string[];
}

export interface Mapping {
  flow: string;
  constructs?: Construct[];
  parameters?: ParameterMapping[];
  gaps?: Gap[];
}

export interface ProductFile {
  competitor: string;
  product: string;
  display_name: string;
  docs?: string;
  verified_on?: string;
  sources?: string[];
  mappings?: Mapping[];
  unmapped?: { name: string; description?: string; suggested_flow?: string }[];
  open_questions?: string[];
  file: string;
}

export interface TelnyxTarget {
  flow: string;
  verified_on?: string;
  recommended: { product: string; why?: string };
  alternatives?: { product: string; when?: string }[];
  docs?: string[];
  skills?: string[];
  examples?: { path: string; description?: string }[];
  setup_steps?: string[];
  snippets?: Record<string, string>;
  gotchas?: string[];
  open_questions?: string[];
}

export interface Competitor {
  id: string;
  detection: Detection;
  products: ProductFile[];
}

export interface Knowledge {
  root: string;
  flows: FlowType[];
  flowById: Map<string, FlowType>;
  competitors: Competitor[];
  competitorById: Map<string, Competitor>;
  telnyx: Map<string, TelnyxTarget>;
  /** Problems found while loading. Empty for a healthy knowledge base. */
  problems: string[];
}

export function defaultKnowledgeRoot(): string {
  // This module lives in src/ (tsx) or dist/ (built); knowledge/ is a sibling of both.
  return join(dirname(fileURLToPath(import.meta.url)), '..', 'knowledge');
}

function readYaml(path: string, problems: string[]): unknown {
  try {
    return parse(readFileSync(path, 'utf8'));
  } catch (error) {
    problems.push(`${path}: does not parse as YAML (${(error as Error).message.split('\n')[0]})`);
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function listYaml(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.yaml') || name.endsWith('.yml'))
    .sort();
}

function checkRegexes(label: string, patterns: unknown, problems: string[]): void {
  if (patterns === undefined) return;
  if (!Array.isArray(patterns)) {
    problems.push(`${label}: expected a list of regexes`);
    return;
  }
  for (const pattern of patterns) {
    try {
      new RegExp(String(pattern));
    } catch {
      problems.push(`${label}: invalid regex ${JSON.stringify(pattern)}`);
    }
  }
}

function checkDetection(path: string, detection: Detection, problems: string[]): void {
  for (const [language, patterns] of Object.entries(detection.imports ?? {})) {
    checkRegexes(`${path} imports.${language}`, patterns, problems);
  }
  checkRegexes(`${path} api_hosts`, detection.api_hosts, problems);
  checkRegexes(`${path} env_vars`, detection.env_vars, problems);
  checkRegexes(`${path} mentions`, detection.mentions, problems);
  for (const markup of detection.markup ?? []) {
    checkRegexes(`${path} markup ${markup.name} file_patterns`, markup.file_patterns, problems);
    checkRegexes(`${path} markup ${markup.name} content_patterns`, markup.content_patterns, problems);
  }
}

export function loadKnowledge(root: string = defaultKnowledgeRoot()): Knowledge {
  const problems: string[] = [];
  const flowsDoc = readYaml(join(root, 'flows.yaml'), problems);
  const flows: FlowType[] =
    isRecord(flowsDoc) && Array.isArray(flowsDoc.flows) ? (flowsDoc.flows as FlowType[]) : [];
  if (flows.length === 0) problems.push(`${join(root, 'flows.yaml')}: no flow types defined`);

  const flowById = new Map<string, FlowType>();
  for (const flow of flows) {
    if (!flow?.id) {
      problems.push('flows.yaml: a flow type has no id');
      continue;
    }
    if (flowById.has(flow.id)) problems.push(`flows.yaml: duplicate flow id ${flow.id}`);
    flowById.set(flow.id, {
      ...flow,
      signals: flow.signals ?? [],
      parameters: flow.parameters ?? [],
      acceptance_criteria: flow.acceptance_criteria ?? [],
      verification: flow.verification ?? [],
    });
  }

  const competitors: Competitor[] = [];
  const competitorsDir = join(root, 'competitors');
  const competitorIds = existsSync(competitorsDir)
    ? readdirSync(competitorsDir)
        .filter((name) => statSync(join(competitorsDir, name)).isDirectory())
        .sort()
    : [];

  for (const id of competitorIds) {
    const dir = join(competitorsDir, id);
    const detectionPath = join(dir, 'detection.yaml');
    if (!existsSync(detectionPath)) {
      problems.push(`${dir}: missing detection.yaml`);
      continue;
    }
    const detection = readYaml(detectionPath, problems);
    if (!isRecord(detection)) continue;
    const typed = detection as unknown as Detection;
    if (typed.competitor !== id) {
      problems.push(`${detectionPath}: competitor "${typed.competitor}" does not match folder "${id}"`);
    }
    checkDetection(detectionPath, typed, problems);

    const products: ProductFile[] = [];
    for (const name of listYaml(dir)) {
      if (name === 'detection.yaml') continue;
      const path = join(dir, name);
      const doc = readYaml(path, problems);
      if (!isRecord(doc)) continue;
      const product = { ...(doc as unknown as ProductFile), file: `competitors/${id}/${name}` };
      if (product.competitor !== id) {
        problems.push(`${path}: competitor "${product.competitor}" does not match folder "${id}"`);
      }
      for (const mapping of product.mappings ?? []) {
        if (!flowById.has(mapping.flow)) {
          problems.push(`${path}: mapping references unknown flow "${mapping.flow}"`);
        }
      }
      products.push(product);
    }
    competitors.push({ id, detection: typed, products });
  }

  const telnyx = new Map<string, TelnyxTarget>();
  const telnyxDir = join(root, 'telnyx');
  for (const name of listYaml(telnyxDir)) {
    const path = join(telnyxDir, name);
    const doc = readYaml(path, problems);
    if (!isRecord(doc)) continue;
    const target = doc as unknown as TelnyxTarget;
    if (!flowById.has(target.flow)) {
      problems.push(`${path}: target references unknown flow "${target.flow}"`);
      continue;
    }
    if (name.replace(/\.ya?ml$/, '') !== target.flow) {
      problems.push(`${path}: file name should be ${target.flow}.yaml`);
    }
    if (!target.recommended?.product) problems.push(`${path}: missing recommended.product`);
    telnyx.set(target.flow, target);
  }

  return {
    root,
    flows: [...flowById.values()],
    flowById,
    competitors,
    competitorById: new Map(competitors.map((c) => [c.id, c])),
    telnyx,
    problems,
  };
}

/** All mappings a competitor has for a flow type, across its product files. */
export function mappingsFor(knowledge: Knowledge, competitor: string, flow: string): Mapping[] {
  const entry = knowledge.competitorById.get(competitor);
  if (!entry) return [];
  return entry.products.flatMap((product) =>
    (product.mappings ?? []).filter((mapping) => mapping.flow === flow),
  );
}

export function normalizeParameterName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}
