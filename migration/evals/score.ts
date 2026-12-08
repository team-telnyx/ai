import { isDeepStrictEqual } from 'node:util';
import type { FlowInstance, FlowsDoc } from '../src/flows.js';

export interface SetScore {
  expected: number;
  found: number;
  matched: number;
  precision: number;
  recall: number;
  missing: string[];
  extra: string[];
}

export function scoreSet(expected: string[], found: string[]): SetScore {
  const wanted = new Set(expected);
  const got = new Set(found);
  const matched = [...wanted].filter((x) => got.has(x));
  return {
    expected: wanted.size,
    found: got.size,
    matched: matched.length,
    precision: got.size === 0 ? (wanted.size === 0 ? 1 : 0) : matched.length / got.size,
    recall: wanted.size === 0 ? 1 : matched.length / wanted.size,
    missing: [...wanted].filter((x) => !got.has(x)).sort(),
    extra: [...got].filter((x) => !wanted.has(x)).sort(),
  };
}

export interface ClassificationScore extends SetScore {
  f1: number;
  /** Share of golden parameters the classifier recorded (with the same value when the golden value is literal). */
  parameterRecall: number;
}

function label(flow: FlowInstance): string {
  return `${flow.competitor}:${flow.flow}@${flow.locations.map((l) => l.path).join('+')}`;
}

function sharesPath(a: FlowInstance, b: FlowInstance): boolean {
  const paths = new Set(a.locations.map((l) => l.path));
  return b.locations.some((l) => paths.has(l.path));
}

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function sameValue(a: unknown, b: unknown): boolean {
  // Structured parameters (assistantOverrides, tags) compare by content; String() would make every object "[object Object]".
  if ((typeof a === 'object' && a !== null) || (typeof b === 'object' && b !== null)) return isDeepStrictEqual(a, b);
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

/**
 * Scores a classifier's flows.json against the golden one. A candidate flow
 * matches a golden flow when competitor and flow type agree and they share a
 * file. Each golden flow matches at most one candidate.
 */
export function scoreClassification(golden: FlowsDoc, candidate: FlowsDoc): ClassificationScore {
  // Maximum one-to-one matching (augmenting paths), so the score doesn't depend on candidate order.
  const fits = (g: FlowInstance, c: FlowInstance) => c.flow === g.flow && c.competitor === g.competitor && sharesPath(g, c);
  const owner: (number | undefined)[] = candidate.flows.map(() => undefined);
  const augment = (gi: number, seen: Set<number>): boolean => {
    for (let ci = 0; ci < candidate.flows.length; ci += 1) {
      if (seen.has(ci) || !fits(golden.flows[gi], candidate.flows[ci])) continue;
      seen.add(ci);
      if (owner[ci] === undefined || augment(owner[ci]!, seen)) {
        owner[ci] = gi;
        return true;
      }
    }
    return false;
  };
  golden.flows.forEach((_, gi) => augment(gi, new Set()));
  const matchOf = new Map<number, number>(owner.flatMap((gi, ci) => (gi === undefined ? [] : [[gi, ci] as [number, number]])));
  const pairs: [FlowInstance, FlowInstance][] = [];
  const missing: string[] = [];
  golden.flows.forEach((g, gi) => {
    const ci = matchOf.get(gi);
    if (ci === undefined) missing.push(label(g));
    else pairs.push([g, candidate.flows[ci]]);
  });
  const unused = candidate.flows.filter((_, ci) => owner[ci] === undefined);
  const precision = candidate.flows.length === 0 ? 0 : pairs.length / candidate.flows.length;
  const recall = golden.flows.length === 0 ? 1 : pairs.length / golden.flows.length;
  // Every golden parameter counts, so a missed flow lowers parameter recall instead of dropping out.
  const expectedParams = golden.flows.reduce((sum, g) => sum + Object.keys(g.parameters ?? {}).length, 0);
  let foundParams = 0;
  for (const [g, c] of pairs) {
    const candidateParams = new Map(Object.entries(c.parameters ?? {}).map(([k, v]) => [normalizeKey(k), v]));
    for (const [key, value] of Object.entries(g.parameters ?? {})) {
      const normalized = normalizeKey(key);
      if (!candidateParams.has(normalized)) continue;
      if (value === null || sameValue(value, candidateParams.get(normalized))) foundParams += 1;
    }
  }
  return {
    expected: golden.flows.length,
    found: candidate.flows.length,
    matched: pairs.length,
    precision,
    recall,
    f1: precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall),
    parameterRecall: expectedParams === 0 ? 1 : foundParams / expectedParams,
    missing: missing.sort(),
    extra: unused.map(label).sort(),
  };
}

/**
 * Flow-type agreement: the plan has one task per flow type, so splitting one
 * flow into several instances costs nothing here. Scores the set of
 * "competitor:flow" pairs.
 */
export function scoreFlowTypes(golden: FlowsDoc, candidate: FlowsDoc): SetScore & { f1: number } {
  // Every plan gets a numbers task, and labels disagree on whether a configured sender number counts, so leave it out.
  const key = (flows: FlowsDoc['flows']) => flows.filter((f) => f.flow !== 'platform.numbers').map((f) => `${f.competitor}:${f.flow}`);
  const score = scoreSet(key(golden.flows), key(candidate.flows));
  const f1 = score.precision + score.recall === 0 ? 0 : (2 * score.precision * score.recall) / (score.precision + score.recall);
  return { ...score, f1 };
}
