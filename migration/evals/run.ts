/**
 * Eval harness. For each fixture app it measures:
 *   - scan: did we find the expected providers and files?
 *   - knowledge coverage: for the golden flows, does the knowledge base have a
 *     Telnyx target, a competitor mapping, and mappings for the parameters used?
 *   - classification (optional): for each candidate flows.json an agent produced
 *     (evals/.out/candidates/<fixture>/<label>.json), precision, recall and
 *     parameter recall against the golden flows.
 * It also writes the generated plan for each fixture to evals/.out/<fixture>/
 * so people can read what customers would get.
 *
 * Usage: npm run eval [-- --json]
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateFlows, type FlowsDoc } from '../src/flows.js';
import { loadKnowledge, mappingsFor } from '../src/knowledge.js';
import { buildPlan } from '../src/plan.js';
import { buildAgentPrompt } from '../src/render/agent-prompt.js';
import { toMarkdown } from '../src/render/document.js';
import { buildGuide } from '../src/render/guide.js';
import { estimateCosts, loadPricing } from '../src/pricing.js';
import { buildFacts, defaultProse } from '../src/report/model.js';
import { renderReport } from '../src/report/render.js';
import { scan } from '../src/scan.js';
import type { Usage } from '../src/pricing.js';
import { scoreClassification, scoreSet, type ClassificationScore, type SetScore } from './score.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixturesDir = join(here, 'fixtures');
const outDir = join(here, '.out');

interface Expected {
  description: string;
  providers: string[];
  files: string[];
  flows: FlowsDoc;
  usage?: Usage;
}

interface FixtureReport {
  fixture: string;
  scanProviders: SetScore;
  scanFiles: SetScore;
  coverage: {
    flows: number;
    withTarget: number;
    withMapping: number;
    parameters: number;
    mappedParameters: number;
    blockers: number;
  };
  goldenValid: string[];
  candidates: Record<string, ClassificationScore | { invalid: string[] }>;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

function main(): number {
  const json = process.argv.includes('--json');
  const knowledge = loadKnowledge();
  if (knowledge.problems.length > 0) {
    console.error(`Knowledge base has ${knowledge.problems.length} problem(s); fix them first:`);
    for (const p of knowledge.problems) console.error(`  - ${p}`);
    return 1;
  }
  const fixtures = readdirSync(fixturesDir).filter((name) => existsSync(join(fixturesDir, name, 'expected.json'))).sort();
  const reports: FixtureReport[] = [];

  for (const fixture of fixtures) {
    const expected = JSON.parse(readFileSync(join(fixturesDir, fixture, 'expected.json'), 'utf8')) as Expected;
    const inventory = scan({ root: join(fixturesDir, fixture, 'app'), knowledge, toolVersion: 'eval' });
    const goldenValid = validateFlows(expected.flows, knowledge);

    const plan = buildPlan(expected.flows, knowledge, inventory);
    const fixtureOut = join(outDir, fixture);
    mkdirSync(fixtureOut, { recursive: true });
    writeFileSync(join(fixtureOut, 'inventory.json'), `${JSON.stringify(inventory, null, 2)}\n`);
    writeFileSync(join(fixtureOut, 'MIGRATION_GUIDE.md'), toMarkdown(buildGuide(plan)));
    const facts = buildFacts(plan, estimateCosts(loadPricing(knowledge.root), plan.providers.map((p) => p.id), [...new Set(expected.flows.flows.map((f) => f.flow))], expected.usage));
    writeFileSync(join(fixtureOut, 'MIGRATION_REPORT.html'), renderReport(facts, defaultProse(facts), { date: 'eval' }));
    writeFileSync(join(fixtureOut, 'AGENT_PROMPT.md'), toMarkdown(buildAgentPrompt(plan)));

    let parameters = 0;
    let mappedParameters = 0;
    for (const task of plan.tasks) {
      for (const instance of task.instances) {
        parameters += instance.parameters.length;
        mappedParameters += instance.parameters.filter((p) => p.telnyx !== undefined).length;
      }
    }
    const golden = expected.flows.flows;
    const candidates: FixtureReport['candidates'] = {};
    const candidateDir = join(outDir, 'candidates', fixture);
    if (existsSync(candidateDir)) {
      for (const file of readdirSync(candidateDir).filter((f) => f.endsWith('.json')).sort()) {
        const doc = JSON.parse(readFileSync(join(candidateDir, file), 'utf8'));
        const errors = validateFlows(doc, knowledge);
        candidates[file.replace(/\.json$/, '')] = errors.length > 0 ? { invalid: errors } : scoreClassification(expected.flows, doc as FlowsDoc);
      }
    }

    reports.push({
      fixture,
      scanProviders: scoreSet(expected.providers, inventory.providers.map((p) => p.competitor)),
      scanFiles: scoreSet(expected.files, inventory.files.map((f) => f.path)),
      coverage: {
        flows: golden.length,
        withTarget: golden.filter((f) => knowledge.telnyx.has(f.flow)).length,
        withMapping: golden.filter((f) => mappingsFor(knowledge, f.competitor, f.flow).length > 0).length,
        parameters,
        mappedParameters,
        blockers: plan.openItems.filter((i) => i.kind === 'blocker_gap').length,
      },
      goldenValid,
      candidates,
    });
  }

  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'report.json'), `${JSON.stringify(reports, null, 2)}\n`);

  if (process.argv.includes('--check')) {
    // CI gate: the fixtures are small and fully labelled, so anything short of a perfect scan and full coverage is a regression.
    const failures = reports.flatMap((r) => [
      ...(r.goldenValid.length > 0 ? [`${r.fixture}: expected.json is invalid (${r.goldenValid.join('; ')})`] : []),
      ...(r.scanProviders.recall < 1 || r.scanProviders.precision < 1 ? [`${r.fixture}: providers missing ${r.scanProviders.missing.join(', ') || '-'}, extra ${r.scanProviders.extra.join(', ') || '-'}`] : []),
      ...(r.scanFiles.recall < 1 ? [`${r.fixture}: files missed ${r.scanFiles.missing.join(', ')}`] : []),
      ...(r.coverage.withTarget < r.coverage.flows || r.coverage.withMapping < r.coverage.flows ? [`${r.fixture}: knowledge coverage ${r.coverage.withTarget}/${r.coverage.withMapping} of ${r.coverage.flows}`] : []),
      ...(r.coverage.mappedParameters < r.coverage.parameters ? [`${r.fixture}: ${r.coverage.parameters - r.coverage.mappedParameters} parameter(s) unmapped`] : []),
    ]);
    if (failures.length > 0) {
      console.error(`Eval check failed:\n${failures.map((f) => `  - ${f}`).join('\n')}`);
      return 1;
    }
    console.log(`Eval check passed: ${reports.length} fixtures, perfect scan and full knowledge coverage.`);
    return 0;
  }
  if (json) {
    console.log(JSON.stringify(reports, null, 2));
    return 0;
  }

  console.log('Scan and knowledge coverage\n');
  console.log('| Fixture | Providers (recall / precision) | Files (recall / precision) | Telnyx target | Competitor mapping | Parameters mapped | Blockers |');
  console.log('| --- | --- | --- | --- | --- | --- | --- |');
  for (const r of reports) {
    const c = r.coverage;
    console.log(
      `| ${r.fixture} | ${pct(r.scanProviders.recall)} / ${pct(r.scanProviders.precision)} | ${pct(r.scanFiles.recall)} / ${pct(r.scanFiles.precision)} | ${c.withTarget}/${c.flows} | ${c.withMapping}/${c.flows} | ${c.mappedParameters}/${c.parameters} | ${c.blockers} |`,
    );
  }
  const misses = reports.flatMap((r) => [
    ...r.scanProviders.missing.map((m) => `${r.fixture}: provider not found: ${m}`),
    ...r.scanFiles.missing.map((m) => `${r.fixture}: file not found: ${m}`),
    ...r.scanFiles.extra.map((m) => `${r.fixture}: unexpected file: ${m}`),
    ...r.goldenValid.map((m) => `${r.fixture}: golden flows invalid: ${m}`),
  ]);
  if (misses.length > 0) console.log(`\n${misses.map((m) => `- ${m}`).join('\n')}`);

  const candidateRows = reports.flatMap((r) => Object.entries(r.candidates).map(([name, score]) => ({ fixture: r.fixture, name, score })));
  if (candidateRows.length > 0) {
    console.log('\nClassification\n');
    console.log('| Fixture | Candidate | Precision | Recall | F1 | Parameter recall | Missed |');
    console.log('| --- | --- | --- | --- | --- | --- | --- |');
    for (const { fixture, name, score } of candidateRows) {
      if ('invalid' in score) {
        console.log(`| ${fixture} | ${name} | invalid: ${score.invalid.length} error(s) | | | | |`);
      } else {
        console.log(`| ${fixture} | ${name} | ${pct(score.precision)} | ${pct(score.recall)} | ${pct(score.f1)} | ${pct(score.parameterRecall)} | ${score.missing.join(', ')} |`);
      }
    }
  } else {
    console.log('\nNo classification candidates yet. Produce some with evals/classify.sh.');
  }
  console.log(`\nPlans written to ${join('evals', '.out')}/<fixture>/.`);
  return 0;
}

process.exitCode = main();
