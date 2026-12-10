import { decisionItems, formatLocation, parameterChecks, type Plan, type PlanTask } from '../plan.js';
import { Doc } from './document.js';
import { buildSetup } from './setup.js';

function providerList(plan: Plan): string {
  const names = plan.providers.map((p) => p.name);
  if (names.length === 0) return 'your current provider';
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

function targetLabel(task: PlanTask): string {
  return task.target ? task.target.recommended.product : 'No target in knowledge base yet';
}

const SEVERITY_LABEL: Record<string, string> = {
  blocker: 'Blocker',
  workaround: 'Needs a workaround',
  cosmetic: 'Minor',
};

export function guideTitle(plan: Plan): string {
  return `Migration guide: ${providerList(plan)} to Telnyx`;
}

/** The human-readable guide: scope, risks, steps outside the code, cutover. */
export function buildGuide(plan: Plan): Doc {
  const doc = new Doc();
  const realTasks = plan.tasks.filter((t) => !t.implicit);
  const instanceCount = realTasks.reduce((sum, t) => sum + t.instances.length, 0);
  const blockers = plan.openItems.filter((i) => i.kind === 'blocker_gap').length;
  const decisions = decisionItems(plan);
  const checks = parameterChecks(plan);
  const located = (item: { text: string; locations?: { path: string; start_line?: number; end_line?: number }[] }) =>
    `${item.text}${item.locations && item.locations.length > 0 ? ` (${item.locations.map((l) => `\`${formatLocation(l)}\``).join(', ')})` : ''}`;

  doc.heading(1, guideTitle(plan));
  doc.paragraph(
    `This codebase has **${instanceCount} flow${instanceCount === 1 ? '' : 's'}** to migrate across ${realTasks.length} flow type${realTasks.length === 1 ? '' : 's'}, plus the platform changes every migration needs. ` +
      `${decisions.length === 0 ? 'Nothing needs a decision before work starts.' : `**${decisions.length} open item${decisions.length === 1 ? '' : 's'}** need a person to decide${blockers > 0 ? `, including ${blockers} feature${blockers === 1 ? '' : 's'} with no direct Telnyx equivalent` : ''}.`}` +
      `${checks.length === 0 ? '' : ` Developers also check ${checks.length} provider parameter${checks.length === 1 ? '' : 's'} against the Telnyx docs (see "Parameters to check").`}`,
  );
  doc.paragraph(
    'Your coding agent can make the code changes by following `AGENT_PROMPT.md` in this folder. This guide is for the people who own the migration. It was generated on your machine by `telnyx-migrate`; no code was sent to Telnyx.',
  );

  doc.heading(2, 'What will change');
  doc.table(
    ['Flow type', 'Provider', 'Where', 'Telnyx target'],
    plan.tasks.map((task) => [
      `${task.flow.name} (\`${task.flow.id}\`)`,
      task.implicit ? plan.providers.map((p) => p.name).join(', ') : [...new Set(task.instances.map((i) => i.competitorName))].join(', '),
      task.implicit
        ? 'Applies to every provider touchpoint'
        : task.instances.flatMap((i) => i.locations.map((l) => `\`${formatLocation(l)}\``)).join('<br>'),
      targetLabel(task),
    ]),
  );

  if (decisions.length > 0) {
    doc.heading(2, 'Decisions needed');
    doc.paragraph('Resolve these before or during the migration. The agent prompt tells the coding agent to stop and ask about each one.');
    doc.list(decisions.map(located));
  }

  if (checks.length > 0) {
    doc.heading(2, 'Parameters to check');
    doc.paragraph('A developer checklist, not decisions: these provider parameters have no entry in the knowledge base yet. The coding agent looks each one up in the Telnyx docs and asks only if it finds no equivalent.');
    for (const task of plan.tasks) {
      const rows = task.instances.flatMap((i) => i.parameters.filter((p) => p.telnyx === undefined).map((p) => ({ instance: i, name: p.name })));
      if (rows.length === 0) continue;
      doc.heading(3, task.flow.name);
      const byName = new Map<string, { provider: string; where: Set<string> }>();
      for (const { instance, name } of rows) {
        const key = `${instance.competitorName}|${name}`;
        const entry = byName.get(key) ?? { provider: instance.competitorName, where: new Set<string>() };
        for (const l of instance.locations) entry.where.add(`\`${formatLocation(l)}\``);
        byName.set(key, entry);
      }
      doc.list([...byName.entries()].map(([key, e]) => `${e.provider} \`${key.split('|').slice(1).join('|')}\` (${[...e.where].join(', ')})`));
    }
  }

  doc.heading(2, 'Before you change any code');
  doc.paragraph('These steps happen in the Telnyx portal or with your current provider, not in code. Porting and messaging registration usually take the longest, so start them first.');
  const steps = new Set<string>([
    'Create a Telnyx account and an API key. Store the key in your secret manager or environment; never commit it.',
    'Decide which numbers to port and which to replace. Porting keeps your existing numbers and typically takes days to weeks, so request it early.',
  ]);
  if (plan.tasks.some((t) => t.flow.category === 'messaging')) {
    steps.add('Register your messaging use cases (10DLC brands and campaigns, or toll-free verification) on Telnyx. Sending from unregistered numbers is filtered by carriers.');
  }
  for (const task of plan.tasks) {
    for (const step of task.target?.setup_steps ?? []) steps.add(step);
  }
  doc.list([...steps], true);
  if (buildSetup(plan)) {
    doc.paragraph('`SETUP.md` in this folder has `telnyx` CLI commands that create the free configuration (applications, connections, profiles) so you can test as soon as the code is ready. It buys nothing.');
  }

  if (plan.consoleConfig.length > 0) {
    doc.heading(3, 'Configuration stored in your provider dashboard');
    doc.paragraph('Check whether you use any of these. They are not visible in code, so the scan cannot see them.');
    doc.table(
      ['Provider', 'Item', 'How to export it'],
      plan.consoleConfig.map((c) => [c.provider, c.docs ? `[${c.name}](${c.docs})` : c.name, c.export ?? '']),
    );
  }

  doc.heading(2, 'Flow by flow');
  for (const task of plan.tasks) {
    doc.heading(3, `${task.number}. ${task.flow.name}`);
    if (task.implicit) {
      doc.paragraph(`${task.flow.description} Every migration needs this step, even though the classifier did not record it as a separate flow.`);
    } else {
      doc.list(
        task.instances.map((i) =>
          `${i.summary} (${i.competitorName}; ${i.locations.map((l) => `\`${formatLocation(l)}\``).join(', ')}${i.confidence === 'low' ? '; **low confidence**' : ''})${i.notes ? ` Notes: ${i.notes}` : ''}`,
        ),
      );
    }
    if (task.target) {
      doc.paragraph(`**Telnyx target:** ${task.target.recommended.product}.${task.target.recommended.why ? ` ${task.target.recommended.why}` : ''}`);
    } else {
      doc.paragraph('**Telnyx target:** not yet in the knowledge base; see the Telnyx docs.');
    }
    const differences = [
      ...task.instances.flatMap((i) => i.parameters.filter((p) => p.difference).map((p) => `\`${p.name}\`: ${p.difference}`)),
      ...task.unsetDifferences.map((d) => `\`${d.competitor}\`: ${d.difference}`),
    ];
    if (differences.length > 0) {
      doc.heading(4, 'Behaviour differences');
      doc.list([...new Set(differences)]);
    }
    if (task.gaps.length > 0) {
      doc.heading(4, 'Gaps');
      doc.table(
        ['Feature', 'Impact', 'Workaround'],
        task.gaps.map((g) => [g.feature, SEVERITY_LABEL[g.severity] ?? g.severity, g.workaround ?? '']),
      );
    }
  }

  doc.heading(2, 'Cutover and rollback');
  doc.list(
    [
      'Build and test the Telnyx version on a branch, with test numbers, while production stays on your current provider.',
      'Point one low-risk number or a small share of traffic at the Telnyx version and watch error rates, delivery and call quality.',
      'Move the remaining numbers. Keep your old provider account and configuration until traffic has run cleanly for an agreed period.',
      'To roll back, point the numbers or webhooks back at the old configuration. Ported numbers cannot be moved back instantly, so finish testing before porting.',
    ],
    true,
  );

  if (plan.knowledgeDates.length > 0) {
    doc.heading(2, 'Knowledge base versions');
    doc.paragraph('The mappings in this guide were last checked against vendor documentation on these dates.');
    doc.table(['File', 'Verified on'], plan.knowledgeDates.map((d) => [`\`${d.file}\``, d.verified_on]));
  }
  return doc;
}
