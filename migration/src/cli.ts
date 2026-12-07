import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { renderClassifyPrompt } from './classify-prompt.js';
import { validateFlows, type FlowsDoc } from './flows.js';
import { defaultKnowledgeRoot, loadKnowledge, type Knowledge } from './knowledge.js';
import { lintKnowledge } from './lint.js';
import { buildPlan, type Plan } from './plan.js';
import { estimateCosts, loadPricing, validateUsage, type Usage } from './pricing.js';
import { buildAgentPrompt } from './render/agent-prompt.js';
import { toMarkdown } from './render/document.js';
import { buildGuide } from './render/guide.js';
import { DEFAULT_MODEL, buildChatRequest, requestAiProse, type Fetch } from './report/ai.js';
import { buildFacts, defaultProse } from './report/model.js';
import { renderReport } from './report/render.js';
import { scan, type Inventory } from './scan.js';

export const DEFAULT_OUT_DIR = 'telnyx-migration';

const HELP = `telnyx-migrate: plan a migration to Telnyx. Runs locally; your code never leaves your machine.

Usage:
  telnyx-migrate scan [--root <dir>] [--out <dir>]
      Find provider usage. Writes inventory.json and CLASSIFY_PROMPT.md.
      Next: have your coding agent follow CLASSIFY_PROMPT.md to write flows.json.

  telnyx-migrate plan [--root <dir>] [--out <dir>] [--flows <file>] [--usage <file>]
      Build the migration plan from flows.json. Writes AGENT_PROMPT.md,
      MIGRATION_GUIDE.md and MIGRATION_REPORT.html.

  telnyx-migrate report [--usage <file>] [--ai] [--model <id>] [--print-request]
      Rebuild MIGRATION_REPORT.html, the shareable report with costs, effort and
      risks. With --ai, summary text is written by a model on Telnyx Inference
      using the TELNYX_API_KEY environment variable. Only computed facts are
      sent, never code; --print-request shows exactly what would be sent.

  telnyx-migrate validate-knowledge [--knowledge <dir>]
      Check the knowledge base for errors (for contributors).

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
}

export interface Deps {
  env?: Record<string, string | undefined>;
  fetch?: Fetch;
  today?: () => string;
}

const defaultIo: Io = {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
};

function display(path: string): string {
  const rel = relative(process.cwd(), path);
  return rel === '' ? '.' : rel.startsWith('..') ? path : rel;
}

interface Loaded {
  plan: Plan;
  flowIds: string[];
  usage?: Usage;
}

function loadInputs(
  io: Io,
  knowledge: Knowledge,
  outDir: string,
  flowsOption: string | undefined,
  usageOption: string | undefined,
): Loaded | number {
  const flowsPath = resolve(flowsOption ?? join(outDir, 'flows.json'));
  if (!existsSync(flowsPath)) {
    io.err(`No flows file at ${display(flowsPath)}. Run \`telnyx-migrate scan\` and have your agent follow CLASSIFY_PROMPT.md first.`);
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
  return { plan: buildPlan(doc, knowledge, inventory), flowIds: [...new Set(doc.flows.map((f) => f.flow))], usage };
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
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${HELP}`);
    return 1;
  }
  const { values, positionals } = parsed;
  if (values.version) {
    io.out(packageVersion());
    return 0;
  }
  const command = positionals[0];
  if (values.help || !command) {
    io.out(HELP);
    return command || values.help ? 0 : 1;
  }

  const knowledgeRoot = values.knowledge ? resolve(values.knowledge) : defaultKnowledgeRoot();
  const knowledge = loadKnowledge(knowledgeRoot);
  const root = resolve(values.root ?? '.');
  const outDir = resolve(values.out ?? join(root, DEFAULT_OUT_DIR));
  const env = deps.env ?? process.env;
  const today = deps.today ?? (() => new Date().toISOString().slice(0, 10));

  if (command === 'validate-knowledge') {
    const pricing = loadPricing(knowledgeRoot);
    const problems = [...knowledge.problems, ...pricing.problems];
    if (problems.length > 0) {
      io.err(`Knowledge base has ${problems.length} problem(s):`);
      for (const problem of problems) io.err(`  - ${problem}`);
      return 1;
    }
    io.out(
      `Knowledge base OK: ${knowledge.flows.length} flow types, ${knowledge.competitors.length} competitors, ${knowledge.telnyx.size} Telnyx targets, ${pricing.vendors.size} price lists.`,
    );
    const warnings = lintKnowledge(knowledge);
    if (warnings.length > 0) {
      io.out(`${warnings.length} warning(s):`);
      for (const warning of warnings) io.out(`  - ${warning}`);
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
    const inventory = scan({ root, knowledge, toolVersion: packageVersion(), exclude: [outDir] });
    mkdirSync(outDir, { recursive: true });
    const inventoryPath = join(outDir, 'inventory.json');
    const promptPath = join(outDir, 'CLASSIFY_PROMPT.md');
    writeFileSync(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`);
    writeFileSync(promptPath, renderClassifyPrompt(inventory, knowledge, display(outDir)));
    if (inventory.providers.length === 0) {
      io.out(`No supported provider found in ${inventory.stats.files_scanned} files.`);
    } else {
      io.out(`Found ${inventory.providers.map((p) => `${p.display_name} (${p.files} file${p.files === 1 ? '' : 's'})`).join(', ')} in ${inventory.stats.files_scanned} files scanned.`);
    }
    io.out(`Wrote ${display(inventoryPath)} and ${display(promptPath)}.`);
    io.out(`Next: ask your coding agent to follow ${display(promptPath)}, then run \`telnyx-migrate plan\`.`);
    return 0;
  }

  if (command === 'plan' || command === 'report') {
    const loaded = loadInputs(io, knowledge, outDir, values.flows, values.usage);
    if (typeof loaded === 'number') return loaded;
    const { plan, flowIds, usage } = loaded;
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
      try {
        const result = await requestAiProse(facts, prose, { apiKey, model, fetch: deps.fetch });
        prose = result.prose;
        aiModel = model;
        for (const reason of result.rejected) io.err(`Kept the default text for ${reason}.`);
      } catch (error) {
        io.err(`${(error as Error).message}\nWrote the report with default text instead.`);
      }
    }

    mkdirSync(outDir, { recursive: true });
    const reportPath = join(outDir, 'MIGRATION_REPORT.html');
    writeFileSync(reportPath, renderReport(facts, prose, { date: today(), aiModel }));

    if (command === 'report') {
      io.out(`Wrote ${display(reportPath)}${aiModel ? ` (text by ${aiModel})` : ''}.`);
      if (!facts.costs.hasUsage) io.out(`Tip: add monthly volumes with --usage (see \`telnyx-migrate --help\`) to estimate savings.`);
      return 0;
    }

    const written = [
      ['AGENT_PROMPT.md', toMarkdown(buildAgentPrompt(plan))],
      ['MIGRATION_GUIDE.md', toMarkdown(buildGuide(plan))],
    ] as const;
    for (const [name, content] of written) writeFileSync(join(outDir, name), content);
    io.out(`Planned ${plan.tasks.length} tasks with ${plan.openItems.length} open item(s).`);
    io.out(`Wrote ${[...written.map(([name]) => display(join(outDir, name))), display(reportPath)].join(', ')}.`);
    io.out(`Next: ask your coding agent to follow ${display(join(outDir, 'AGENT_PROMPT.md'))}. Share MIGRATION_REPORT.html with your team; \`telnyx-migrate report --ai\` adds written summaries.`);
    return 0;
  }

  io.err(`Unknown command "${command}".\n\n${HELP}`);
  return 1;
}
