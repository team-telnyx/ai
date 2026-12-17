import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { renderClassifyPrompt } from './classify-prompt.js';
import { validateFlows, type FlowsDoc } from './flows.js';
import { defaultKnowledgeRoot, loadKnowledge, type Knowledge } from './knowledge.js';
import { lintKnowledge } from './lint.js';
import { buildPlan, decisionItems, parameterChecks, type Plan } from './plan.js';
import { estimateCosts, loadPricing, validateUsage, type Usage } from './pricing.js';
import { buildAgentPrompt } from './render/agent-prompt.js';
import { toMarkdown } from './render/document.js';
import { buildGuide } from './render/guide.js';
import { buildSetup } from './render/setup.js';
import { runSetup } from './setup-apply.js';
import { ignoreInGit } from './gitignore.js';
import { DEFAULT_MODEL, buildChatRequest, requestAiProse, type Fetch } from './report/ai.js';
import { buildFacts, defaultProse } from './report/model.js';
import { renderReport } from './report/render.js';
import { scan, type Inventory } from './scan.js';
import { Ui, plural, seconds } from './ui.js';
import { USAGE_IMPORTERS, parseUsageRecords } from './usage-import.js';
import { EXPORTERS, ExportError, redactSecrets } from './export.js';

export const DEFAULT_OUT_DIR = 'telnyx-migration';

const HELP = `telnyx-migrate: plan a migration to Telnyx. Runs locally; your code never leaves your machine.

Usage:
  telnyx-migrate scan [--root <dir>] [--out <dir>]
      Find provider usage. Writes inventory.json and CLASSIFY_PROMPT.md.
      Next: have your coding agent follow CLASSIFY_PROMPT.md to write flows.json,
      then run plan to get the report. The report needs flows.json.

  telnyx-migrate plan [--root <dir>] [--out <dir>] [--flows <file>] [--usage <file>]
      Build the migration plan from the flows.json your coding agent wrote.
      Writes AGENT_PROMPT.md, MIGRATION_GUIDE.md and MIGRATION_REPORT.html, plus
      SETUP.md with telnyx CLI commands for the free Telnyx configuration.

  telnyx-migrate setup [--apply]
      Create the free Telnyx configuration from SETUP.md (profiles, applications,
      connections) with the standard telnyx CLI. Lists what it would create;
      --apply creates it, writes the IDs to <out>/telnyx.env and an undo script.
      Reads PREFIX, COUNTRY and the webhook URLs SETUP.md names from the
      environment, and TELNYX_API_KEY. Never buys numbers.

  telnyx-migrate report [--usage <file>] [--ai] [--model <id>] [--print-request]
      Rebuild MIGRATION_REPORT.html, the shareable report with costs, effort and
      risks. With --ai, summary text is written by a model on Telnyx Inference
      using the TELNYX_API_KEY environment variable. Only computed facts are
      sent, never code; --print-request shows exactly what would be sent.

  telnyx-migrate usage --from twilio <export> [--out <dir>]
      Turn a provider usage export into usage.json for the cost comparison.
      Twilio: the Usage Records export (console CSV, or the API as .json or
      .csv). Runs locally; scaled to one month from the export's dates.

  telnyx-migrate export --from <twilio|vapi|elevenlabs> [--out <dir>]
      Export configuration that lives in the provider's dashboard (Twilio
      Studio flows, number webhooks, TwiML Apps, Messaging Services; Vapi
      assistants and tools; ElevenLabs agents) to <out>/provider-config/,
      using your own credentials from the environment. Read-only; nothing is
      sent to Telnyx. Run scan again afterwards.

  telnyx-migrate validate-knowledge [--knowledge <dir>] [--strict]
      Check the knowledge base for errors (for contributors). --strict also
      fails on lint warnings.

Options:
  --root <dir>        Codebase to scan (default: current directory)
  --out <dir>         Output folder (default: <root>/${DEFAULT_OUT_DIR})
  --flows <file>      Classified flows (default: <out>/flows.json)
  --usage <file>      Monthly usage per provider, for the cost comparison
                      (default: <out>/usage.json if present)
  --ai                Write report text with Telnyx Inference (needs TELNYX_API_KEY)
  --model <id>        Model for --ai (default: ${DEFAULT_MODEL})
  --print-request     With --ai, print the request instead of sending it
  --knowledge <dir>   Use a different knowledge base folder
  --no-color          Plain output (also NO_COLOR=1; plain when not a terminal)
  -h, --help          Show this help
  -v, --version       Show the version
`;

function packageVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'));
    return String(pkg.version);
  } catch {
    return '0.0.0';
  }
}

export interface Io {
  out: (text: string) => void;
  err: (text: string) => void;
  /** Whether stdout / stderr are interactive terminals. Omitted means plain output. */
  tty?: { out: boolean; err: boolean };
}

export interface Deps {
  env?: Record<string, string | undefined>;
  fetch?: Fetch;
  today?: () => string;
}

const defaultIo: Io = {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
  tty: { out: Boolean(process.stdout.isTTY), err: Boolean(process.stderr.isTTY) },
};

/** "TeXML outbound call (POST /texml/calls/{id})" → "TeXML outbound call"; long names are cut at 44 characters. */
function shortProductName(name: string): string {
  const base = name.replace(/\s*\(.*\)\s*$/, '');
  return base.length > 44 ? `${base.slice(0, 43)}…` : base;
}

/**
 * How to run this CLI again, as the user (or their agent) should type it: the
 * npx form when launched through npx, the bare name when it is on PATH, or
 * node plus the absolute script path (a checkout or a local install).
 */
export function selfCommand(env: Record<string, string | undefined>, script = process.argv[1] ?? ''): string {
  if (/[\\/]_npx[\\/]/.test(script) || env.npm_command === 'exec') return 'npx @telnyx/migrate';
  for (const dir of (env.PATH ?? '').split(delimiter)) {
    if (!dir) continue;
    try {
      if (realpathSync(join(dir, 'telnyx-migrate')) === realpathSync(script)) return 'telnyx-migrate';
    } catch {
      // not on this PATH entry
    }
  }
  return script ? `node ${shellQuote(script)}` : 'telnyx-migrate';
}

/** Quotes a path for a POSIX shell when it needs it (spaces, quotes, $...). */
export function shellQuote(value: string): string {
  return /^[\w@%+=:,./~-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Exported dashboard config and usage hold phone numbers, webhook URLs and volumes: keep them out of git. */
function ignoreSensitiveOutput(outDir: string): void {
  ignoreInGit(outDir, ['provider-config/', 'usage.json']);
}

function flowsByCompetitor(doc: FlowsDoc): Record<string, string[]> {
  const byCompetitor: Record<string, string[]> = {};
  for (const f of doc.flows) (byCompetitor[f.competitor] ??= []).includes(f.flow) || byCompetitor[f.competitor].push(f.flow);
  return byCompetitor;
}

const TAGLINE = 'Plan your move to Telnyx. Runs locally; your code never leaves this machine.';

function display(path: string): string {
  const rel = relative(process.cwd(), path);
  return rel === '' ? '.' : rel.startsWith('..') ? path : rel;
}
function toPromptPath(path: string): string {
  return path.replace(/\\/g, '/');
}



interface Loaded {
  plan: Plan;
  /** Classified flow types per competitor, for the cost comparison. */
  flowIds: Record<string, string[]>;
  usage?: Usage;
}

function loadInputs(
  io: Io,
  knowledge: Knowledge,
  outDir: string,
  flowsOption: string | undefined,
  usageOption: string | undefined,
  root?: string,
  self = 'telnyx-migrate',
): Loaded | number {
  const flowsPath = resolve(flowsOption ?? join(outDir, 'flows.json'));
  if (!existsSync(flowsPath)) {
    const promptPath = join(outDir, 'CLASSIFY_PROMPT.md');
    const scanned = existsSync(promptPath);
    io.err(`No flows file at ${display(flowsPath)}. The plan and MIGRATION_REPORT.html are built from flows.json, which your coding agent writes:`);
    io.err(`  1. ${scanned ? `Done: \`${self} scan\` wrote ${display(promptPath)}.` : `Run \`${self} scan\` to write CLASSIFY_PROMPT.md.`}`);
    io.err(`  2. Ask your coding agent: "Follow ${display(promptPath)}". It writes ${display(join(outDir, 'flows.json'))}.`);
    io.err(`  3. Run \`${self} plan\` to write MIGRATION_REPORT.html, MIGRATION_GUIDE.md and AGENT_PROMPT.md.`);
    return 1;
  }
  let flowsDoc: unknown;
  try {
    flowsDoc = JSON.parse(readFileSync(flowsPath, 'utf8'));
  } catch (error) {
    io.err(`${display(flowsPath)} is not valid JSON: ${(error as Error).message}`);
    return 1;
  }
  const errors = validateFlows(flowsDoc, knowledge);
  if (errors.length > 0) {
    io.err(`${display(flowsPath)} has ${errors.length} error(s):`);
    for (const error of errors) io.err(`  - ${error}`);
    return 1;
  }
  const inventoryPath = join(outDir, 'inventory.json');
  let inventory: Inventory | undefined;
  if (existsSync(inventoryPath)) {
    try {
      inventory = JSON.parse(readFileSync(inventoryPath, 'utf8')) as Inventory;
    } catch {
      io.err(`Ignoring ${display(inventoryPath)}: not valid JSON.`);
    }
  }
  const usagePath = usageOption ? resolve(usageOption) : join(outDir, 'usage.json');
  let usage: Usage | undefined;
  if (existsSync(usagePath)) {
    try {
      const result = validateUsage(JSON.parse(readFileSync(usagePath, 'utf8')));
      if (result.errors.length > 0) {
        io.err(`${display(usagePath)} has ${result.errors.length} error(s):`);
        for (const error of result.errors) io.err(`  - ${error}`);
        return 1;
      }
      usage = result.usage;
    } catch (error) {
      io.err(`${display(usagePath)} is not valid JSON: ${(error as Error).message}`);
      return 1;
    }
  } else if (usageOption) {
    io.err(`No usage file at ${display(usagePath)}.`);
    return 1;
  }
  const doc = flowsDoc as FlowsDoc;
  const readSource = root
    ? (path: string) => {
        // Only regular files inside the repo (after resolving symlinks), and nothing huge.
        try {
          const file = realpathSync(resolve(root, path));
          const rel = relative(realpathSync(root), file);
          if (rel.startsWith('..') || isAbsolute(rel)) return undefined;
          const stat = statSync(file);
          return stat.isFile() && stat.size <= 2_000_000 ? readFileSync(file, 'utf8') : undefined;
        } catch {
          return undefined;
        }
      }
    : undefined;
  return { plan: buildPlan(doc, knowledge, inventory, { readSource }), flowIds: flowsByCompetitor(doc), usage };
}

export async function main(argv: string[], io: Io = defaultIo, deps: Deps = {}): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        root: { type: 'string' },
        out: { type: 'string' },
        flows: { type: 'string' },
        usage: { type: 'string' },
        knowledge: { type: 'string' },
        ai: { type: 'boolean' },
        model: { type: 'string' },
        'print-request': { type: 'boolean' },
        apply: { type: 'boolean' },
        'no-color': { type: 'boolean' },
        strict: { type: 'boolean' },
        from: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${HELP}`);
    return 1;
  }
  const { values, positionals } = parsed;
  const env = deps.env ?? process.env;
  const ui = Ui.detect(env, { noColor: values['no-color'] }, io.out, io.tty?.out ?? false, io.tty?.err ?? false);
  const self = selfCommand(env);
  if (values.version) {
    io.out(packageVersion());
    return 0;
  }
  const command = positionals[0];
  if (!command && !values.help && ui.rich) {
    // A friendly start for someone who just typed the command.
    ui.banner(packageVersion(), TAGLINE);
    ui.heading('Get started');
    ui.steps([
      `${ui.code(`${self} scan`)}  ${ui.dim('find Twilio, Vonage, Plivo, Bandwidth, SignalWire, Sinch, Vapi and ElevenLabs usage')}`,
      `Ask your coding agent to follow ${ui.code('telnyx-migration/CLASSIFY_PROMPT.md')}`,
      `${ui.code(`${self} plan`)}  ${ui.dim('writes the agent prompt, the guide and a shareable cost report')}`,
    ]);
    ui.heading('Also');
    ui.table([
      [ui.green('usage --from twilio <file>'), ui.dim('real monthly volumes from a Twilio usage export')],
      [ui.green('export --from <provider>'), ui.dim('dashboard config: Studio flows, number webhooks, assistants')],
      [ui.green('report --ai'), ui.dim('written summaries via Telnyx Inference (facts only, never code)')],
    ]);
    ui.line();
    ui.line(`  ${ui.dim('All options:')} ${ui.code(`${self} --help`)}`);
    ui.line();
    return 0;
  }

  if (values.help || !command) {
    ui.banner(packageVersion(), TAGLINE);
    io.out(ui.rich ? HELP.replace(/^(\s+)(telnyx-migrate [\w-]+)/gm, (_, space, cmd) => `${space}${ui.green(cmd)}`).replace(/^(Usage|Options):/gm, (h) => ui.bold(h)) : HELP);
    return command || values.help ? 0 : 1;
  }

  const knowledgeRoot = values.knowledge ? resolve(values.knowledge) : defaultKnowledgeRoot();
  const knowledge = loadKnowledge(knowledgeRoot);
  const root = resolve(values.root ?? '.');
  const outDir = resolve(values.out ?? join(root, DEFAULT_OUT_DIR));
  const today = deps.today ?? (() => new Date().toISOString().slice(0, 10));

  if (command === 'validate-knowledge') {
    const pricing = loadPricing(knowledgeRoot);
    const problems = [...knowledge.problems, ...pricing.problems];
    if (problems.length > 0) {
      io.err(`Knowledge base has ${problems.length} problem(s):`);
      for (const problem of problems) io.err(`  - ${problem}`);
      return 1;
    }
    ui.success(
      `Knowledge base OK: ${knowledge.flows.length} flow types, ${knowledge.competitors.length} competitors, ${knowledge.telnyx.size} Telnyx targets, ${pricing.vendors.size} price lists.`,
    );
    const warnings = lintKnowledge(knowledge);
    if (warnings.length > 0) {
      io.out(`${warnings.length} warning(s):`);
      for (const warning of warnings) io.out(`  - ${warning}`);
      if (values.strict) return 1;
    }
    return 0;
  }

  if (command === 'export') {
    const provider = values.from;
    if (!provider || !EXPORTERS[provider]) {
      io.err(`Usage: telnyx-migrate export --from <${Object.keys(EXPORTERS).join('|')}>`);
      return 1;
    }
    ui.banner(packageVersion(), TAGLINE);
    const spinner = ui.spinner(`Reading ${provider} configuration (read-only)`);
    let result;
    try {
      result = await EXPORTERS[provider](env, deps.fetch ?? (globalThis.fetch as unknown as Fetch));
    } catch (error) {
      spinner.stop();
      io.err(error instanceof ExportError ? error.message : `Export failed: ${(error as Error).message}`);
      return 1;
    }
    const dir = join(outDir, 'provider-config', provider);
    // Nothing exported and every request failed (an expired key, say): keep the earlier snapshot.
    if (result.files.length === 0 && result.warnings.length > 0) {
      spinner.stop();
      io.err(`Nothing exported from ${provider}; ${existsSync(dir) ? 'the earlier export is kept' : 'no files written'}.`);
      for (const warning of result.warnings) io.err(`  - ${warning}`);
      return 1;
    }
    // A fresh snapshot: files from an earlier export of a since-deleted resource would be classified as live.
    // Resource types whose request failed keep their earlier export instead.
    if (existsSync(dir)) {
      for (const entry of readdirSync(dir)) {
        if (!result.failed.includes(entry)) rmSync(join(dir, entry), { recursive: true, force: true });
      }
    }
    ignoreSensitiveOutput(outDir);
    for (const file of result.files) {
      const path = join(dir, ...file.name.split('/').map((part) => part.replace(/[^\w.-]/g, '_')));
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, `${JSON.stringify(redactSecrets(file.data), null, 2)}\n`);
    }
    if (ui.rich) spinner.succeed(`Exported ${plural(result.files.length, 'file')} from ${provider}`);
    else spinner.stop();
    ui.line(ui.rich ? '' : `Exported ${result.files.length} file(s) from ${provider} to ${display(dir)}.`);
    ui.heading('Exported');
    ui.table(result.summary.map((line) => [line]));
    for (const warning of result.warnings) ui.warn(warning);
    ui.heading('Next');
    ui.steps([`Run ${ui.code(`${self} scan${values.root ? ` --root ${shellQuote(display(root))}` : ''}${values.out ? ` --out ${shellQuote(display(outDir))}` : ''}`)} again so the classify prompt lists these files`]);
    if (ui.rich) ui.line();
    return 0;
  }

  if (command === 'usage') {
    const provider = values.from;
    const file = positionals[1];
    if (!provider || !USAGE_IMPORTERS[provider] || !file) {
      io.err(`Usage: telnyx-migrate usage --from <${Object.keys(USAGE_IMPORTERS).join('|')}> <export file>`);
      return 1;
    }
    let records;
    try {
      records = parseUsageRecords(readFileSync(resolve(file), 'utf8'));
    } catch (error) {
      io.err(`Could not read ${file}: ${(error as Error).message}`);
      return 1;
    }
    const result = USAGE_IMPORTERS[provider](records);
    if (result.imported.length === 0) {
      io.err(`No usable ${provider} usage categories in ${file}. Skipped: ${result.skipped.map((s) => s.category).join(', ') || 'none'}.`);
      return 1;
    }
    const usagePath = values.usage ? resolve(values.usage) : join(outDir, 'usage.json');
    let existing: Record<string, unknown> = {};
    if (existsSync(usagePath)) {
      try {
        existing = JSON.parse(readFileSync(usagePath, 'utf8'));
      } catch {
        io.err(`${display(usagePath)} is not valid JSON; not overwriting it.`);
        return 1;
      }
    }
    // The usage file may wrap vendors in { "usage": { ... } }; validateUsage and report read that envelope first.
    // Imported keys replace the provider's matching keys; quantities entered by hand (lookups, say) stay.
    const withImport = (vendors: Record<string, unknown>) => {
      const current = vendors[provider];
      const kept = current && typeof current === 'object' && !Array.isArray(current) ? (current as Record<string, unknown>) : {};
      return { ...vendors, [provider]: { ...kept, ...result.quantities } };
    };
    const envelope = existing.usage;
    const merged = envelope && typeof envelope === 'object' && !Array.isArray(envelope)
      ? { ...existing, usage: withImport(envelope as Record<string, unknown>) }
      : withImport(existing);
    const check = validateUsage(merged);
    if (check.errors.length > 0) {
      for (const error of check.errors) io.err(`  - ${error}`);
      return 1;
    }
    mkdirSync(dirname(usagePath), { recursive: true });
    if (dirname(usagePath) === outDir) ignoreSensitiveOutput(outDir);
    writeFileSync(usagePath, `${JSON.stringify(merged, null, 2)}\n`);
    const period = result.days === null
      ? 'no dates in the export; quantities used as monthly'
      : result.scale === 1 ? `${result.days} days, used as one month` : `${result.days} days, scaled to one month (x${result.scale.toFixed(3)})`;
    ui.banner(packageVersion(), TAGLINE);
    ui.success(`Imported ${plural(result.imported.length, 'usage category', 'usage categories')} from ${display(resolve(file))} (${period})`);
    ui.heading('Monthly quantities');
    ui.table(result.imported.map((i) => [i.category, ui.dim('→'), i.key, i.quantity.toLocaleString('en-US')]));
    if (result.skipped.length > 0) {
      ui.heading('Not used');
      ui.table(result.skipped.map((s) => [ui.dim(s.category), ui.dim(s.reason)]));
    }
    ui.heading('Wrote');
    ui.files([display(usagePath)]);
    const reportCmd = `${self} report${values.root ? ` --root ${shellQuote(display(root))}` : ''}${values.out ? ` --out ${shellQuote(display(outDir))}` : ''}${values.usage ? ` --usage ${shellQuote(display(usagePath))}` : ''}`;
    ui.line(ui.rich ? '' : `Next: run \`${reportCmd}\` (or \`plan\` with the same options) to include these volumes in the cost comparison.`);
    if (ui.rich) {
      ui.heading('Next');
      ui.steps([`Run ${ui.code(reportCmd)} to include these volumes in the cost comparison`]);
      ui.line();
    }
    return 0;
  }

  if (knowledge.problems.length > 0) {
    io.err('Warning: the knowledge base has problems; results may be incomplete. Run `telnyx-migrate validate-knowledge` for details.');
  }

  if (command === 'scan') {
    if (!existsSync(root)) {
      io.err(`No such directory: ${root}`);
      return 1;
    }
    ui.banner(packageVersion(), TAGLINE);
    const started = Date.now();
    const spinner = ui.spinner(`Scanning ${display(root)}`);
    const inventory = scan({
      root,
      knowledge,
      toolVersion: packageVersion(),
      exclude: [outDir, join(root, DEFAULT_OUT_DIR)],
      onProgress: (count, path) => spinner.update(`Scanning ${plural(count, 'file')}  ${ui.dim(path)}`),
    });
    mkdirSync(outDir, { recursive: true });
    const inventoryPath = join(outDir, 'inventory.json');
    const promptPath = join(outDir, 'CLASSIFY_PROMPT.md');
    writeFileSync(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`);
    // The agent runs from the repository root; the user runs from wherever they are.
    const outFromRoot = relative(root, outDir).startsWith('..') ? outDir : relative(root, outDir) || '.';
    const promptOutFromRoot = toPromptPath(outFromRoot);
    const agentPlan = `${self} plan${outDir === join(root, DEFAULT_OUT_DIR) ? '' : ` --out ${shellQuote(promptOutFromRoot)}`}`;
    const where = `${values.root ? ` --root ${shellQuote(display(root))}` : ''}${values.out ? ` --out ${shellQuote(display(outDir))}` : ''}`;
    const exportedDir = join(outDir, 'provider-config');
    const exported: string[] = [];
    const collect = (dir: string) => {
      for (const name of readdirSync(dir).sort()) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) collect(path);
        else if (name.endsWith('.json')) {
          const relativePath = relative(root, path);
          const exportedPath = relativePath.startsWith('..') ? path : relativePath;
          exported.push(toPromptPath(exportedPath));
        }
      }
    };
    if (existsSync(exportedDir)) collect(exportedDir);
    writeFileSync(promptPath, renderClassifyPrompt(inventory, knowledge, promptOutFromRoot, agentPlan, exported, `${self} export`));
    if (ui.rich) {
      spinner.succeed(`Scanned ${plural(inventory.stats.files_scanned, 'file')} in ${seconds(Date.now() - started)}`);
      if (inventory.providers.length === 0) {
        ui.warn('No supported provider found. Supported: ' + knowledge.competitors.map((c) => c.detection.display_name ?? c.id).join(', ') + '.');
      } else {
        ui.heading('Providers found');
        ui.table(
          inventory.providers.map((p) => [
            ui.bold(p.display_name),
            plural(p.files, 'file'),
            ui.dim([...new Set(p.packages.map((pkg) => pkg.name))].slice(0, 3).join(', ')),
          ]),
          { bullet: '●' },
        );
      }
      ui.heading('Wrote');
      ui.files([display(inventoryPath), display(promptPath)]);
      ui.heading('Next');
      ui.steps([
        `Ask your coding agent: ${ui.code(`Follow ${display(promptPath)}`)}. It classifies each flow and writes ${display(join(outDir, 'flows.json'))}`,
        `Run ${ui.code(`${self} plan${where}`)}. It writes MIGRATION_REPORT.html, MIGRATION_GUIDE.md and AGENT_PROMPT.md`,
      ]);
      ui.line();
      return 0;
    }
    spinner.stop();
    if (inventory.providers.length === 0) {
      io.out(`No supported provider found in ${inventory.stats.files_scanned} files.`);
    } else {
      io.out(`Found ${inventory.providers.map((p) => `${p.display_name} (${p.files} file${p.files === 1 ? '' : 's'})`).join(', ')} in ${inventory.stats.files_scanned} files scanned.`);
    }
    io.out(`Wrote ${display(inventoryPath)} and ${display(promptPath)}.`);
    io.out(`Next: ask your coding agent to follow ${display(promptPath)}; it writes flows.json. Then run \`${self} plan${where}\` to write MIGRATION_REPORT.html, MIGRATION_GUIDE.md and AGENT_PROMPT.md.`);
    return 0;
  }

  if (command === 'setup') {
    const loaded = loadInputs(io, knowledge, outDir, values.flows, values.usage, root, self);
    if (typeof loaded === 'number') return loaded;
    return runSetup(loaded.plan, { apply: Boolean(values.apply), outDir, env, out: io.out, err: io.err, self });
  }

  if (command === 'plan' || command === 'report') {
    const loaded = loadInputs(io, knowledge, outDir, values.flows, values.usage, root, self);
    if (typeof loaded === 'number') return loaded;
    const { plan, flowIds, usage } = loaded;
    ui.banner(packageVersion(), TAGLINE);
    const costs = estimateCosts(loadPricing(knowledgeRoot), plan.providers.map((p) => p.id), flowIds, usage);
    const facts = buildFacts(plan, costs);
    let prose = defaultProse(facts);
    let aiModel: string | undefined;

    if (command === 'report' && values.ai) {
      const model = values.model ?? DEFAULT_MODEL;
      if (values['print-request']) {
        const request = buildChatRequest(facts, model);
        io.out(`POST ${request.url}\nAuthorization: Bearer $TELNYX_API_KEY\n\n${JSON.stringify(request.body, null, 2)}`);
        return 0;
      }
      const apiKey = env.TELNYX_API_KEY;
      if (!apiKey) {
        io.err('--ai needs a Telnyx API key in the TELNYX_API_KEY environment variable. Nothing was sent.');
        return 1;
      }
      const spinner = ui.spinner(`Writing report summaries with ${model} on Telnyx Inference (only computed facts are sent)`);
      try {
        const result = await requestAiProse(facts, prose, { apiKey, model, fetch: deps.fetch });
        prose = result.prose;
        aiModel = model;
        if (ui.rich) spinner.succeed(`Summaries written by ${model}`);
        else spinner.stop();
        for (const reason of result.rejected) io.err(`Kept the default text for ${reason}.`);
      } catch (error) {
        spinner.stop();
        io.err(`${(error as Error).message}\nWrote the report with default text instead.`);
      }
    }

    mkdirSync(outDir, { recursive: true });
    const reportPath = join(outDir, 'MIGRATION_REPORT.html');
    writeFileSync(reportPath, renderReport(facts, prose, { date: today(), aiModel }));

    const savingsLine = () => {
      if (!ui.rich) return;
      const c = facts.costs;
      ui.heading('Estimated cost');
      if (c.hasUsage && c.monthlyCurrent > 0) {
        const fmt = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: c.currency });
        const bundled = c.totalsIncludeBundled ? ' *includes voice AI prices that bundle different components' : '';
        ui.table([
          ['Today', fmt(c.monthlyCurrent) + ui.dim(' / month')],
          ['On Telnyx', (c.monthlySavings > 0 ? ui.green(fmt(c.monthlyTelnyx)) : fmt(c.monthlyTelnyx)) + ui.dim(' / month')],
          c.monthlySavings > 0
            ? ['Saving', ui.bold(ui.green(`${fmt(c.annualSavings)} a year`)) + ui.dim(` (${Math.round(c.savingsPercent)}%)${bundled}`)]
            : ['Difference', `${fmt(-c.annualSavings)} a year more on Telnyx at list prices` + ui.dim(` (see the report for each rate)${bundled}`)],
        ]);
      } else {
        ui.line(`  ${ui.dim('Per-unit list prices only. Add monthly volumes with')} ${ui.code('--usage usage.json')} ${ui.dim('for totals.')}`);
      }
    };

    if (command === 'report') {
      if (ui.rich) {
        ui.success(`Report ready${aiModel ? ui.dim(` (text by ${aiModel})`) : ''}`);
        savingsLine();
        ui.heading('Wrote');
        ui.files([display(reportPath)]);
        ui.line();
        return 0;
      }
      io.out(`Wrote ${display(reportPath)}${aiModel ? ` (text by ${aiModel})` : ''}.`);
      if (!facts.costs.hasUsage) io.out(`Tip: add monthly volumes with --usage (see \`telnyx-migrate --help\`) to estimate savings.`);
      return 0;
    }

    const setup = buildSetup(plan);
    const written: [string, string][] = [
      ['AGENT_PROMPT.md', toMarkdown(buildAgentPrompt(plan))],
      ['MIGRATION_GUIDE.md', toMarkdown(buildGuide(plan))],
      ...(setup ? [['SETUP.md', toMarkdown(setup)] as [string, string]] : []),
    ];
    for (const [name, content] of written) writeFileSync(join(outDir, name), content);
    // A plan that no longer needs setup commands must not leave an older SETUP.md behind.
    if (!setup) rmSync(join(outDir, 'SETUP.md'), { force: true });
    if (ui.rich) {
      const decisions = decisionItems(plan);
      const checks = parameterChecks(plan).length;
      ui.success(`Planned ${plural(plan.tasks.length, 'task')} with ${plural(decisions.length, 'decision')}${checks > 0 ? ` and ${plural(checks, 'parameter')} to check` : ''}`);
      ui.heading('Tasks');
      ui.table(
        plan.tasks.map((task) => [
          ui.dim(String(task.number).padStart(2)),
          task.flow.name,
          ui.dim('→'),
          ui.green(shortProductName(task.target?.recommended.product ?? 'no Telnyx target yet')),
        ]),
      );
      if (decisions.length > 0) {
        ui.heading('Needs a decision');
        for (const item of decisions.slice(0, 5)) ui.warn(item.text.length > 140 ? `${item.text.slice(0, 139)}…` : item.text);
        if (decisions.length > 5) ui.line(ui.dim(`  …and ${decisions.length - 5} more in MIGRATION_GUIDE.md`));
      }
      savingsLine();
      ui.heading('Wrote');
      ui.files([...written.map(([name]) => display(join(outDir, name))), display(reportPath)]);
      ui.heading('Next');
      ui.steps([
        `Ask your coding agent: ${ui.code(`Follow ${display(join(outDir, 'AGENT_PROMPT.md'))}`)}`,
        `Share ${display(reportPath)} with your team`,
        `Optional: ${ui.code(`${self} report --ai`)} for written summaries`,
      ]);
      ui.line();
      return 0;
    }
    io.out(`Planned ${plan.tasks.length} tasks with ${decisionItems(plan).length} decision(s) and ${parameterChecks(plan).length} parameter(s) to check.`);
    io.out(`Wrote ${[...written.map(([name]) => display(join(outDir, name))), display(reportPath)].join(', ')}.`);
    io.out(`Next: ask your coding agent to follow ${display(join(outDir, 'AGENT_PROMPT.md'))}. Share MIGRATION_REPORT.html with your team; \`${self} report --ai\` adds written summaries.`);
    return 0;
  }

  io.err(`Unknown command "${command}".\n\n${HELP}`);
  return 1;
}
