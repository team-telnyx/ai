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

/** Golden parameters of g that the candidate c recorded, with the same value when the golden value is literal. */
function paramsFound(g: FlowInstance, c: FlowInstance): number {
  const candidateParams = new Map(Object.entries(c.parameters ?? {}).map(([k, v]) => [normalizeKey(k), v]));
  let found = 0;
  for (const [key, value] of Object.entries(g.parameters ?? {})) {
    const normalized = normalizeKey(key);
    if (!candidateParams.has(normalized)) continue;
    if (value === null || sameValue(value, candidateParams.get(normalized))) found += 1;
  }
  return found;
}

/**
 * Maximum-weight assignment of rows to columns (Hungarian algorithm, O(n^3)).
 * Returns the column for each row, or undefined when the row is left unassigned.
 */
export function maxWeightAssignment(weights: number[][]): (number | undefined)[] {
  const rows = weights.length;
  const cols = weights.reduce((m, r) => Math.max(m, r.length), 0);
  const n = Math.max(rows, cols);
  if (n === 0) return [];
  // Reduce rather than spread: a 400 x 400 matrix exceeds the engine's argument limit.
  const max = weights.reduce((m, r) => r.reduce((a, x) => Math.max(a, x), m), 0);
  // Minimize cost = max - weight on a square matrix padded with zero-weight cells.
  const cost = (i: number, j: number) => max - (i < rows && j < weights[i].length ? weights[i][j] : 0);
  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(n + 1).fill(0);
  const p = new Array<number>(n + 1).fill(0);
  const way = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= n; i += 1) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(n + 1).fill(Infinity);
    const usedCol = new Array<boolean>(n + 1).fill(false);
    do {
      usedCol[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j += 1) {
        if (usedCol[j]) continue;
        const cur = cost(i0 - 1, j - 1) - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= n; j += 1) {
        if (usedCol[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }
  const result: (number | undefined)[] = new Array(rows).fill(undefined);
  for (let j = 1; j <= n; j += 1) {
    const i = p[j] - 1;
    if (i < rows && j - 1 < cols && j - 1 < weights[i].length && weights[i][j - 1] > 0) result[i] = j - 1;
  }
  return result;
}

/**
 * Scores a classifier's flows.json against the golden one. A candidate flow
 * matches a golden flow when competitor and flow type agree and they share a
 * file. Each golden flow matches at most one candidate.
 */
export function scoreClassification(golden: FlowsDoc, candidate: FlowsDoc): ClassificationScore {
  // Maximum one-to-one matching, so the score doesn't depend on candidate order. Among
  // matchings of that size, prefer the one that recovers the most golden parameters.
  const fits = (g: FlowInstance, c: FlowInstance) => c.flow === g.flow && c.competitor === g.competitor && sharesPath(g, c);
  const expectedParams = golden.flows.reduce((sum, g) => sum + Object.keys(g.parameters ?? {}).length, 0);
  const pairWeight = (g: FlowInstance, c: FlowInstance) => (fits(g, c) ? expectedParams + 1 + paramsFound(g, c) : 0);
  const assignment = maxWeightAssignment(golden.flows.map((g) => candidate.flows.map((c) => pairWeight(g, c))));
  const matchOf = new Map<number, number>();
  assignment.forEach((ci, gi) => {
    if (ci !== undefined && fits(golden.flows[gi], candidate.flows[ci])) matchOf.set(gi, ci);
  });
  const used = new Set(matchOf.values());
  const pairs: [FlowInstance, FlowInstance][] = [];
  const missing: string[] = [];
  golden.flows.forEach((g, gi) => {
    const ci = matchOf.get(gi);
    if (ci === undefined) missing.push(label(g));
    else pairs.push([g, candidate.flows[ci]]);
  });
  const unused = candidate.flows.filter((_, ci) => !used.has(ci));
  const precision = candidate.flows.length === 0 ? 0 : pairs.length / candidate.flows.length;
  const recall = golden.flows.length === 0 ? 1 : pairs.length / golden.flows.length;
  // Every golden parameter counts (expectedParams above), so a missed flow lowers parameter recall instead of dropping out.
  const foundParams = pairs.reduce((sum, [g, c]) => sum + paramsFound(g, c), 0);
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
