/**
 * Checks a migrated fixture app. Usage: tsx evals/e2e/check.ts <fixture> <dir>
 *
 * Generic checks: no competitor usage left (strong scan signals only), the
 * Telnyx SDK is a dependency, and source files parse. Fixture checks in
 * checks/<fixture>.ts install and run the app and replay signed Telnyx
 * webhooks against it. Writes <dir>/E2E_RESULT.json and exits 1 on failure.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadKnowledge } from '../../src/knowledge.js';
import { scan } from '../../src/scan.js';

export interface CheckResult {
  name: string;
  ok: boolean;
  detail?: string;
}

const here = dirname(fileURLToPath(import.meta.url));
const [fixture, dir] = process.argv.slice(2);
if (!fixture || !dir) {
  console.error('usage: tsx evals/e2e/check.ts <fixture> <dir>');
  process.exit(1);
}

function sourceFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      if (name.startsWith('.') || ['node_modules', 'telnyx-migration', '__pycache__', '.venv', 'venv'].includes(name)) continue;
      const path = join(d, name);
      if (statSync(path).isDirectory()) walk(path);
      else out.push(path);
    }
  };
  walk(root);
  return out;
}

const results: CheckResult[] = [];
const knowledge = loadKnowledge(join(here, '..', '..', 'knowledge'));
const expected = JSON.parse(readFileSync(join(here, '..', 'fixtures', fixture, 'expected.json'), 'utf8'));
const competitors: string[] = expected.providers;

// 1. Nothing of the old provider is left, apart from mentions in comments or notes.
const inventory = scan({ root: dir, knowledge, toolVersion: 'e2e', exclude: [join(dir, 'telnyx-migration'), join(dir, 'node_modules')] });
for (const competitor of competitors) {
  const leftovers = inventory.files.flatMap((f) => {
    const lines = readFileSync(join(dir, f.path), 'utf8').split('\n');
    // A match that only appears in a comment ("replaces the twimlets.com hold music") is not usage.
    const code = (n: number) => (lines[n - 1] ?? '').replace(/^\s*(\/\/|#|\*|\/\*).*$/, '').replace(/\s(\/\/|#)\s.*$/, '');
    return f.signals
      .filter((s) => s.competitor === competitor && s.kind !== 'mention' && !f.path.endsWith('.md'))
      .filter((s) => s.kind === 'env_var' || code(s.line).trim() !== '' && (s.kind !== 'api_host' || code(s.line).includes(s.match)))
      .map((s) => `${f.path}:${s.line} ${s.kind} ${s.match}`);
  });
  const packages = inventory.providers.find((p) => p.competitor === competitor)?.packages.map((p) => `${p.manifest}: ${p.name}`) ?? [];
  results.push({
    name: `no ${competitor} usage left`,
    ok: leftovers.length === 0 && packages.length === 0,
    detail: [...packages, ...leftovers].slice(0, 12).join('\n') || undefined,
  });
}

// 2. The Telnyx SDK is a dependency.
const manifests = ['package.json', 'requirements.txt', 'pyproject.toml', 'Gemfile', 'go.mod', 'composer.json'].filter((m) => existsSync(join(dir, m)));
const hasTelnyx = manifests.some((m) => /(^|["'\s])telnyx(["'\s=<>~^@:[]|$)/m.test(readFileSync(join(dir, m), 'utf8')));
results.push({ name: 'Telnyx SDK is a dependency', ok: hasTelnyx, detail: hasTelnyx ? undefined : `checked ${manifests.join(', ')}` });

// 3. Source files parse.
const parseErrors: string[] = [];
for (const file of sourceFiles(dir)) {
  const ext = extname(file);
  try {
    if (['.js', '.mjs', '.cjs'].includes(ext)) execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    else if (ext === '.py') execFileSync('python3', ['-m', 'py_compile', file], { stdio: 'pipe' });
  } catch (error) {
    parseErrors.push(`${relative(dir, file)}: ${String((error as { stderr?: Buffer }).stderr ?? error).split('\n').find((l) => /Error/.test(l)) ?? 'does not parse'}`);
  }
}
results.push({ name: 'source files parse', ok: parseErrors.length === 0, detail: parseErrors.join('\n') || undefined });

// 4. Fixture-specific runtime checks.
const fixtureCheck = join(here, 'checks', `${fixture}.ts`);
if (existsSync(fixtureCheck)) {
  const mod = (await import(fixtureCheck)) as { run: (dir: string) => Promise<CheckResult[]> };
  try {
    results.push(...(await mod.run(dir)));
  } catch (error) {
    results.push({ name: 'runtime checks', ok: false, detail: (error as Error).message });
  }
}

const passed = results.filter((r) => r.ok).length;
writeFileSync(join(dir, 'E2E_RESULT.json'), `${JSON.stringify({ fixture, passed, total: results.length, results }, null, 2)}\n`);
for (const r of results) {
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok || !r.detail ? '' : `\n      ${r.detail.replace(/\n/g, '\n      ')}`}`);
}
console.log(`\n${passed}/${results.length} checks passed for ${fixture}.`);
process.exitCode = passed === results.length ? 0 : 1;
