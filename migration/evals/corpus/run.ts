/**
 * Real-world eval over public repos pinned in corpus.json and labelled by hand.
 * For each cloned repo (see fetch.sh) it measures:
 *   - providers: recall and precision of the scan against the labels
 *   - files: share of labelled flow files the scan flags for the right provider
 *   - knowledge: for each labelled flow, whether a Telnyx target and a
 *     competitor mapping exist
 *   - classification (optional): candidates in evals/.out/corpus-candidates/<id>/<label>.json
 *
 * Usage: npm run eval:corpus [-- --json]   (CORPUS_DIR overrides evals/.corpus)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FlowsDoc } from '../../src/flows.js';
import { loadKnowledge, mappingsFor } from '../../src/knowledge.js';
import { scan } from '../../src/scan.js';
import { scoreClassification, scoreFlowTypes, scoreSet } from '../score.js';

interface LabelledFlow {
  competitor: string;
  flow: string;
  paths: string[];
  parameters?: string[];
  notes?: string;
}

interface CorpusRepo {
  id: string;
  url: string;
  commit: string;
  languages: string[];
  why: string;
  expected: { providers: string[]; flows: LabelledFlow[] };
}

const here = dirname(fileURLToPath(import.meta.url));
const corpus: CorpusRepo[] = JSON.parse(readFileSync(join(here, 'corpus.json'), 'utf8'));
const corpusDir = process.env.CORPUS_DIR ?? join(here, '..', '.corpus');
const candidatesDir = join(here, '..', '.out', 'corpus-candidates');
const knowledge = loadKnowledge(join(here, '..', '..', 'knowledge'));
const pct = (n: number) => `${Math.round(n * 100)}%`;

export function goldenFlows(repo: CorpusRepo): FlowsDoc {
  return {
    schema_version: 1,
    flows: repo.expected.flows.map((f, i) => ({
      id: `g${i + 1}`,
      flow: f.flow,
      competitor: f.competitor,
      summary: f.notes ?? '',
      locations: f.paths.map((path) => ({ path })),
      parameters: Object.fromEntries((f.parameters ?? []).map((p) => [p, null])),
      confidence: 'high',
    })),
  } as FlowsDoc;
}

const rows: Record<string, unknown>[] = [];
const totals = { repos: 0, providerHits: 0, providerExpected: 0, providerFound: 0, fileHits: 0, fileExpected: 0, flows: 0, targets: 0, mappings: 0 };
const knowledgeMisses = new Map<string, number>();

for (const repo of corpus) {
  const root = join(corpusDir, repo.id);
  if (!existsSync(root)) {
    rows.push({ id: repo.id, skipped: 'not cloned' });
    continue;
  }
  totals.repos += 1;
  const started = Date.now();
  const inventory = scan({ root, knowledge, toolVersion: 'eval' });
  const providers = scoreSet(repo.expected.providers, inventory.providers.map((p) => p.competitor));
  totals.providerHits += providers.matched;
  totals.providerExpected += providers.expected;
  totals.providerFound += providers.found;

  const flagged = new Map(inventory.files.map((f) => [f.path, new Set(f.competitors)]));
  const wantedFiles = [...new Set(repo.expected.flows.flatMap((f) => f.paths.map((p) => `${f.competitor}|${p}`)))];
  const missedFiles = wantedFiles.filter((key) => {
    const [competitor, path] = key.split('|');
    return !flagged.get(path)?.has(competitor);
  });
  totals.fileHits += wantedFiles.length - missedFiles.length;
  totals.fileExpected += wantedFiles.length;

  let targets = 0;
  let mappings = 0;
  for (const f of repo.expected.flows) {
    totals.flows += 1;
    if (knowledge.telnyx.has(f.flow)) targets += 1;
    else knowledgeMisses.set(`no Telnyx target: ${f.flow}`, (knowledgeMisses.get(`no Telnyx target: ${f.flow}`) ?? 0) + 1);
    if (mappingsFor(knowledge, f.competitor, f.flow).length > 0) mappings += 1;
    else knowledgeMisses.set(`no mapping: ${f.competitor} ${f.flow}`, (knowledgeMisses.get(`no mapping: ${f.competitor} ${f.flow}`) ?? 0) + 1);
  }
  totals.targets += targets;
  totals.mappings += mappings;

  const classification: Record<string, unknown> = {};
  const candidateDir = join(candidatesDir, repo.id);
  if (existsSync(candidateDir)) {
    for (const file of readdirSync(candidateDir).filter((f) => f.endsWith('.json')).sort()) {
      const candidate = JSON.parse(readFileSync(join(candidateDir, file), 'utf8')) as FlowsDoc;
      const score = scoreClassification(goldenFlows(repo), candidate);
      const types = scoreFlowTypes(goldenFlows(repo), candidate);
      classification[file.replace(/\.json$/, '')] = {
        precision: score.precision, recall: score.recall, f1: score.f1, parameterRecall: score.parameterRecall, missing: score.missing,
        typeF1: types.f1, typeRecall: types.recall, typeMissing: types.missing, typeExtra: types.extra,
      };
    }
  }

  rows.push({
    id: repo.id,
    languages: repo.languages,
    ms: Date.now() - started,
    filesScanned: inventory.stats.files_scanned,
    providers,
    files: { expected: wantedFiles.length, matched: wantedFiles.length - missedFiles.length, missed: missedFiles },
    knowledge: { flows: repo.expected.flows.length, targets, mappings },
    classification,
  });
}

const outDir = join(here, '..', '.out');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'corpus.json'), `${JSON.stringify({ totals, rows }, null, 2)}\n`);

if (process.argv.includes('--json')) {
  process.stdout.write(`${JSON.stringify({ totals, rows }, null, 2)}\n`);
} else {
  const lines = ['| Repo | Languages | Providers (recall / precision) | Labelled files flagged | Knowledge (target / mapping) | Classification: flow types F1 / instances F1 |', '| --- | --- | --- | --- | --- | --- |'];
  for (const row of rows) {
    if (row.skipped) {
      lines.push(`| ${row.id} | | ${row.skipped} | | | |`);
      continue;
    }
    const r = row as any;
    const cls = Object.entries(r.classification as Record<string, any>).map(([k, v]) => `${k}: ${pct(v.typeF1)} / ${pct(v.f1)}${v.typeMissing.length ? ` (missed ${v.typeMissing.join(', ')})` : ''}`).join('<br>');
    const extra = r.providers.extra.length ? ` (+${r.providers.extra.join(', ')})` : '';
    const missing = r.providers.missing.length ? ` (missing ${r.providers.missing.join(', ')})` : '';
    lines.push(`| ${r.id} | ${r.languages.join(', ')} | ${pct(r.providers.recall)} / ${pct(r.providers.precision)}${missing}${extra} | ${r.files.matched}/${r.files.expected} | ${r.knowledge.targets}/${r.knowledge.mappings} of ${r.knowledge.flows} | ${cls} |`);
  }
  lines.push('');
  lines.push(`Repos scanned: ${totals.repos}/${corpus.length}. Provider recall ${pct(totals.providerHits / Math.max(1, totals.providerExpected))}, precision ${pct(totals.providerHits / Math.max(1, totals.providerFound))}. Labelled files flagged ${pct(totals.fileHits / Math.max(1, totals.fileExpected))}. Knowledge: ${totals.targets}/${totals.flows} flows have a Telnyx target, ${totals.mappings}/${totals.flows} a competitor mapping.`);
  const scored = rows.flatMap((r: any) => Object.values(r.classification ?? {}) as any[]);
  if (scored.length > 0) {
    const mean = (k: string) => pct(scored.reduce((sum, v) => sum + v[k], 0) / scored.length);
    lines.push(`Classification over ${scored.length} run(s): flow-type F1 ${mean('typeF1')} (recall ${mean('typeRecall')}), instance F1 ${mean('f1')}. Parameter recall is not shown: corpus labels list config names as well as call parameters.`);
  }
  if (knowledgeMisses.size > 0) {
    lines.push('', 'Knowledge gaps:');
    for (const [miss, count] of [...knowledgeMisses].sort((a, b) => b[1] - a[1])) lines.push(`- ${miss} (${count})`);
  }
  process.stdout.write(`${lines.join('\n')}\n`);
}
