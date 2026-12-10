import type { Knowledge } from './knowledge.js';
import type { Inventory } from './scan.js';

function constructsFor(knowledge: Knowledge, competitor: string, flow: string): string[] {
  const entry = knowledge.competitorById.get(competitor);
  if (!entry) return [];
  const names = new Set<string>();
  for (const product of entry.products) {
    for (const mapping of product.mappings ?? []) {
      if (mapping.flow !== flow) continue;
      for (const construct of mapping.constructs ?? []) names.add(construct.name);
    }
  }
  return [...names];
}

/** Parameter names the knowledge base maps for a flow, in the attribute form code uses ("Gather@speechTimeout" → "speechTimeout"). */
function parameterNamesFor(knowledge: Knowledge, competitor: string, flow: string, limit = 24): string[] {
  const entry = knowledge.competitorById.get(competitor);
  if (!entry) return [];
  const names = new Set<string>();
  for (const product of entry.products) {
    for (const mapping of product.mappings ?? []) {
      if (mapping.flow !== flow) continue;
      for (const parameter of mapping.parameters ?? []) {
        for (const alternative of String(parameter.competitor ?? '').split(/\s+\/\s+/)) {
          const name = alternative.trim();
          if (/^[A-Za-z_][\w.@-]*$/.test(name)) names.add(name.includes('@') ? name.slice(name.lastIndexOf('@') + 1) : name);
        }
      }
    }
  }
  return [...names].slice(0, limit);
}

/**
 * Builds the prompt the customer's own coding agent follows to classify the
 * flows in their codebase. Deterministic: the same inventory and knowledge base
 * always give the same prompt.
 */
export function renderClassifyPrompt(
  inventory: Inventory,
  knowledge: Knowledge,
  outDir: string,
  planCommand = 'telnyx-migrate plan',
  /** Dashboard configuration written by `telnyx-migrate export`, relative to the repository root. */
  exported: string[] = [],
  exportCommand = 'telnyx-migrate export',
): string {
  const competitorIds = inventory.providers.map((p) => p.competitor);
  const lines: string[] = [];
  const push = (...text: string[]) => lines.push(...text);

  push(
    '# Classify the communications flows in this codebase',
    '',
    'You are helping plan a migration to Telnyx. `telnyx-migrate scan` found the provider usage listed below.',
    'Your job is to read the code at those locations and record **what each flow does** in a structured file.',
    'Do not change any code in this step.',
    '',
    '## Rules',
    '',
    `1. Read every file listed under "Where providers are used". Follow calls into helper modules when a flow spans files.`,
    '2. For each distinct flow, pick exactly one flow type id from "Flow types". One file can contain several flows, and one flow can span several files: when the same behaviour (same flow type, same purpose, such as one SMS notification sent from five call sites) appears in several places, record it once with all its `locations`, not once per call site.',
    '3. In `parameters`, record the provider\'s own parameter and attribute names exactly as the code spells them (for example `speechTimeout: "auto"`, `status_callback: null`, `record: "record-from-answer-dual"`), with literal values where the code shows them and `null` where the value is computed at runtime. Never put descriptions in `parameters`; use `summary` or `notes` for those. Record only names the provider defines: not the app\'s own settings, variables or pass-through keys (for example `agent_id` or a custom stream parameter the app invents). Each flow type below lists the names the knowledge base maps.',
    '4. If code uses the provider but matches no flow type, add it to `unclassified` with a one-sentence description. Never force a match.',
    '5. Also record the platform flows (`platform.auth`, `platform.webhook_security`, `platform.webhook_payload`, `platform.numbers`) wherever the code implements them.',
    '6. Set `confidence` to `low` when you are guessing; the plan will flag those flows for a human.',
    '7. Never copy credentials, tokens or phone numbers of real people into the output.',
    '',
    `When you are done, write \`${outDir}/flows.json\` and run \`${planCommand}\` from the repository root. Fix any validation errors it reports.`,
    '',
    '## Providers found',
    '',
  );

  if (inventory.providers.length === 0) {
    push('No supported provider was detected. If you know the codebase uses one, record its flows anyway and add a note.', '');
  } else {
    push('| Provider | Packages | Files with signals | Environment variables |', '| --- | --- | --- | --- |');
    for (const provider of inventory.providers) {
      const packages = provider.packages.map((p) => `${p.name}${p.version ? ` ${p.version}` : ''} (${p.manifest})`).join('<br>') || 'none';
      const env = provider.env_vars.map((v) => `\`${v}\``).join(', ') || 'none';
      push(`| ${provider.display_name} | ${packages} | ${provider.files} | ${env} |`);
    }
    push('');
  }

  const ids = new Set(competitorIds);
  if (ids.has('signalwire') && ids.has('twilio')) {
    push(
      '**SignalWire and Twilio both detected.** SignalWire\'s compatibility SDKs reuse Twilio\'s SDK and TwiML-style markup. Where the code points the client at a `*.signalwire.com` space URL or uses `SIGNALWIRE_*` settings, record those flows with competitor `signalwire`, not `twilio`.',
      '',
    );
  }

  push('## Where providers are used', '');
  if (inventory.files.length === 0) {
    push('No files with provider signals were found.', '');
  } else if (inventory.files.some((f) => f.signals.some((s) => s.kind === 'mention'))) {
    push(
      'Signal kinds: `import`, `api_host`, `markup`, `env_var` and `webhook_header` are direct use. `mention` means the file only names the provider (a wrapper, webhook handler, settings or provider switch); read it to decide whether it implements a flow, and ignore it if the name is incidental.',
      '',
    );
  }
  for (const file of inventory.files) {
    const lineList = [...new Set(file.signals.map((s) => s.line))].slice(0, 25).join(', ');
    const kinds = [...new Set(file.signals.map((s) => s.kind))].join(', ');
    push(`- \`${file.path}\`: ${file.competitors.join(', ')}; ${kinds}; lines ${lineList}`);
  }
  push('');

  if (exported.length > 0) {
    push(
      '## Exported dashboard configuration',
      '',
      'These files were exported from the provider dashboards with `export` (credentials redacted). Read them like code: record each flow they define (a Studio flow, a number\'s webhook, an assistant) with `locations` pointing at the file, and use them to confirm which flows in the code are live.',
      '',
      ...exported.map((f) => `- \`${f}\``),
      '',
    );
  }

  const consoleItems = inventory.providers.flatMap((p) =>
    p.console_config.map((c) => ({ provider: p.display_name, ...c })),
  );
  if (consoleItems.length > 0) {
    push(
      '## Configuration that may live outside the code',
      '',
      `Some flows are configured in the provider dashboard. Ask the user whether they use these, and if so record them as flows with a location pointing at an exported file or at \`console\`. For Twilio, Vapi and ElevenLabs the user can run \`${exportCommand} --from <provider>\` with their own credentials to export this configuration locally, then scan again.`,
      '',
    );
    for (const item of consoleItems) {
      push(`- **${item.provider}: ${item.name}**${item.flow_hint ? ` (usually \`${item.flow_hint}\`)` : ''}${item.export ? `. Export: ${item.export}` : ''}`);
    }
    push('');
  }

  push('## Flow types', '');
  for (const flow of knowledge.flows) {
    push(`### \`${flow.id}\`: ${flow.name}`, '', flow.description, '');
    if (flow.signals.length > 0) push(`Signals: ${flow.signals.join('; ')}.`, '');
    for (const competitor of competitorIds) {
      const constructs = constructsFor(knowledge, competitor, flow.id);
      const name = knowledge.competitorById.get(competitor)?.detection.display_name ?? competitor;
      if (constructs.length > 0) {
        push(`${name} constructs: ${constructs.map((c) => `\`${c}\``).join(', ')}.`, '');
      }
      const parameters = parameterNamesFor(knowledge, competitor, flow.id);
      if (parameters.length > 0) {
        push(`${name} parameters the knowledge base maps (record these when the code sets them): ${parameters.map((p) => `\`${p}\``).join(', ')}.`, '');
      }
    }
    if (flow.parameters.length > 0) {
      push(`Describe in \`summary\` or \`notes\`, not in \`parameters\`: ${flow.parameters.map((p) => `${p.name} (${p.description})`).join('; ')}.`, '');
    }
  }

  push(
    '## Output format',
    '',
    `Write \`${outDir}/flows.json\` in this shape:`,
    '',
    '```json',
    JSON.stringify(
      {
        schema_version: 1,
        flows: [
          {
            id: 'f1',
            flow: 'voice.inbound.ivr',
            competitor: competitorIds[0] ?? 'twilio',
            summary: 'Main support line: menu with sales, support and voicemail options.',
            locations: [{ path: 'src/routes/voice.js', start_line: 12, end_line: 58 }],
            constructs: ['<Gather>', '<Dial>'],
            parameters: { input: 'dtmf speech', speechTimeout: 'auto', numDigits: 1 },
            confidence: 'high',
          },
        ],
        unclassified: [
          {
            competitor: competitorIds[0] ?? 'twilio',
            description: 'Custom wrapper that batches API calls; purpose unclear.',
            locations: [{ path: 'src/lib/batcher.js' }],
          },
        ],
      },
      null,
      2,
    ),
    '```',
    '',
  );
  return lines.join('\n');
}
