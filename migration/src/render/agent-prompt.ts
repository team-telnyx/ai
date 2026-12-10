import { decisionItems, formatLocation, parameterChecks, type OpenItem, type Plan, type PlanTask } from '../plan.js';
import { compareText } from '../order.js';
import { Doc } from './document.js';

const SNIPPET_LANGUAGE: Record<string, string> = {
  javascript: 'javascript',
  python: 'python',
  ruby: 'ruby',
  java: 'java',
  go: 'go',
  csharp: 'csharp',
  php: 'php',
  kotlin: 'kotlin',
  swift: 'swift',
  objc: 'objectivec',
  dart: 'dart',
  typescript: 'typescript',
  html: 'html',
};

/** Languages whose snippets also serve another language when it has none of its own. */
const SNIPPET_FALLBACK: Record<string, string> = { kotlin: 'java', objc: 'swift' };

/** "The IVR is…" → "the IVR is…", but leaves acronyms and code ("TeXML", "SIP") alone. */
function lowerFirst(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? `${text[0].toLowerCase()}${text.slice(1)}` : text;
}

function telnyxCell(value: string | null | undefined): string {
  if (value === undefined) return 'Unknown: check the docs';
  if (value === null) return 'No equivalent';
  return `\`${value}\``;
}

function snippetsFor(task: PlanTask, languages: string[]): [string, string][] {
  const snippets = Object.entries(task.target?.snippets ?? {});
  if (snippets.length === 0) return [];
  const keys = new Set(snippets.map(([language]) => language));
  const accepted = new Set(languages.map((l) => (keys.has(l) ? l : SNIPPET_FALLBACK[l] ?? l)));
  // The scan reports TypeScript as javascript; React Native (typescript) and embed (html) snippets serve the same repos.
  if (accepted.has('javascript')) for (const extra of ['typescript', 'html']) accepted.add(extra);
  // Java Android apps call the Kotlin client SDK (only client-calling targets have kotlin snippets).
  if (accepted.has('java')) accepted.add('kotlin');
  const wanted = languages.length > 0 ? snippets.filter(([language]) => accepted.has(language)) : snippets;
  return (wanted.length > 0 ? wanted : snippets).sort(([a], [b]) => compareText(a, b));
}

/** Skill-name suffix → the scan languages it serves. */
const SKILL_LANGUAGES: Record<string, string[]> = {
  javascript: ['javascript'], js: ['javascript'], 'react-native': ['javascript'],
  python: ['python'], ruby: ['ruby'], go: ['go'], java: ['java', 'kotlin'],
  android: ['java', 'kotlin'], ios: ['swift', 'objc'], flutter: ['dart'], curl: [],
};

/**
 * Keeps the skill variants for the repo's languages: "telnyx-voice-go" goes on a JS + Python repo. A
 * family with no variant for those languages keeps its curl variant, or every variant if it has none.
 */
export function skillsFor(skills: string[], languages: string[]): string[] {
  if (languages.length === 0) return [...skills].sort();
  const suffix = (skill: string) => Object.keys(SKILL_LANGUAGES).sort((a, b) => b.length - a.length).find((s) => skill.endsWith(`-${s}`));
  const families = new Map<string, string[]>();
  for (const skill of skills) {
    const s = suffix(skill);
    const family = s ? skill.slice(0, -(s.length + 1)) : skill;
    families.set(family, [...(families.get(family) ?? []), skill]);
  }
  const kept: string[] = [];
  for (const variants of families.values()) {
    const plain = variants.filter((v) => !suffix(v));
    const matching = variants.filter((v) => { const s = suffix(v); return s !== undefined && SKILL_LANGUAGES[s].some((l) => languages.includes(l)); });
    const curl = variants.filter((v) => suffix(v) === 'curl');
    kept.push(...plain, ...(matching.length > 0 ? matching : curl.length > 0 ? curl : variants.filter((v) => suffix(v))));
  }
  return [...new Set(kept)].sort();
}

/** The prompt the customer's own coding agent follows to make the changes. */
export function buildAgentPrompt(plan: Plan): Doc {
  const doc = new Doc();
  const providers = plan.providers.map((p) => p.name).join(', ') || 'the current provider';
  doc.heading(1, `Migrate this codebase from ${providers} to Telnyx`);
  doc.paragraph(
    `You are migrating this codebase to Telnyx. Work through the ${plan.tasks.length} tasks below in order; platform tasks come first because later tasks depend on them. Each task names the files to change, the Telnyx pattern to use, how parameters map, and how to check the result.`,
  );

  doc.heading(2, 'Rules');
  doc.list(
    [
      'Work on a new branch. Commit after each task so a person can review them one at a time. If you are told not to use git, skip this and say so in your summary.',
      'Never ask for, print, log or commit API keys or other secrets. Read the Telnyx key from the `TELNYX_API_KEY` environment variable.',
      'Do not buy numbers, start porting, register campaigns or run tests that place real calls or send real messages. Those cost money; list them for the human instead.',
      'Preserve behaviour. Where a task lists a behaviour difference, write the code so the user-facing behaviour stays the same, or stop and ask if that is impossible.',
      'Stop and ask the human about anything under "Open items" that affects the task you are on. Do not guess.',
      'Prefer the official Telnyx SDK for the repo\'s language. If a snippet below conflicts with the SDK version installed, follow the installed SDK and note it.',
      'Leave the old provider code path removable but do not delete account-level configuration; cutover is a human decision.',
      'Migrate every location listed under a task, including each app or module that repeats the same pattern. A task is done only when all its locations are. Not being able to compile or run the code here is not a reason to skip a location: write the code and list what is unverified. Skip only what the plan marks as having no Telnyx equivalent or as an open item, and name each skip and its reason in your summary.',
    ],
    true,
  );

  const skills = skillsFor([...new Set(plan.tasks.flatMap((t) => t.target?.skills ?? []))], plan.languages);
  if (skills.length > 0) {
    doc.heading(2, 'Load these Telnyx skills');
    doc.paragraph('If your environment has the Telnyx skills installed (`team-telnyx/ai`), load these for API details beyond the snippets here:');
    doc.list(skills.map((s) => `\`${s}\``));
  }

  const located = (item: OpenItem) =>
    `${item.text}${item.locations && item.locations.length > 0 ? ` (${item.locations.map((l) => `\`${formatLocation(l)}\``).join(', ')})` : ''}`;
  if (decisionItems(plan).length > 0) {
    doc.heading(2, 'Open items');
    doc.paragraph('Ask the human about these before working on the task they affect.');
    doc.list(decisionItems(plan).map(located));
  }
  if (parameterChecks(plan).length > 0) {
    doc.heading(2, 'Parameters to look up');
    doc.paragraph('The knowledge base has no entry for these provider parameters. Look each one up in the Telnyx docs when you reach the task that uses it; ask the human only if you find no equivalent.');
    doc.list(parameterChecks(plan).map(located));
  }

  for (const task of plan.tasks) {
    doc.heading(2, `Task ${task.number}: ${task.flow.name} (\`${task.flow.id}\`)`);

    doc.heading(3, 'Where');
    if (task.implicit) {
      doc.paragraph(`${task.flow.description} This applies everywhere the codebase uses the old provider: find each place this concern is handled and update it.`);
    } else {
      doc.list(
        task.instances.map((i) =>
          `${i.locations.map((l) => `\`${formatLocation(l)}\``).join(', ')}: ${i.summary}${i.constructs.length > 0 ? ` Uses ${i.constructs.map((c) => `\`${c}\``).join(', ')}.` : ''}${i.notes ? ` Notes: ${i.notes}` : ''}${i.confidence === 'low' ? ' **Low confidence: confirm with the human first.**' : ''}`,
        ),
      );
    }

    doc.heading(3, 'Implement with');
    if (task.target) {
      doc.paragraph(`**${task.target.recommended.product}.**${task.target.recommended.why ? ` ${task.target.recommended.why}` : ''}`);
      if (task.target.alternatives && task.target.alternatives.length > 0) {
        doc.list(task.target.alternatives.map((a) => `Alternative: ${a.product}${a.when ? `, when ${lowerFirst(a.when.replace(/^when\s+/i, ''))}` : ''}`));
      }
    } else {
      doc.paragraph('The knowledge base has no Telnyx target for this flow yet. Use the Telnyx docs at https://developers.telnyx.com and the Telnyx skills.');
    }

    const parameterRows = task.instances.flatMap((i) =>
      i.parameters.map((p) => [
        `\`${p.name}\``,
        `\`${JSON.stringify(p.value)}\``,
        telnyxCell(p.telnyx),
        [p.difference ? `**Difference:** ${p.difference}` : '', p.notes ?? ''].filter(Boolean).join(' '),
      ]),
    );
    if (parameterRows.length > 0) {
      doc.heading(3, 'Parameter mapping');
      doc.table([`${providers} parameter`, 'Value in this code', 'Telnyx', 'Notes'], parameterRows);
    }
    const unsetDifferences = task.unsetDifferences;
    if (unsetDifferences.length > 0) {
      doc.heading(3, 'Other differences that apply');
      doc.paragraph('The code does not set these as parameters, but it uses the construct or reads the field, and Telnyx behaves differently. Check each one against the code; set defaults explicitly on Telnyx where the current behaviour matters.');
      doc.list(unsetDifferences.map((d) => `\`${d.competitor}\`${d.telnyx ? ` → \`${d.telnyx}\`` : ''}: ${d.difference}`));
    }

    const snippets = snippetsFor(task, plan.languages);
    if (snippets.length > 0) {
      doc.heading(3, 'Telnyx pattern');
      for (const [language, code] of snippets) doc.code(SNIPPET_LANGUAGE[language] ?? language, code);
    }

    if (task.target?.gotchas && task.target.gotchas.length > 0) {
      doc.heading(3, 'Watch out for');
      doc.list(task.target.gotchas);
    }

    const relevantGaps = task.gaps.filter((g) => task.implicit || task.instances.some((i) => i.competitor === g.competitor));
    if (relevantGaps.length > 0) {
      doc.heading(3, 'Gaps');
      doc.list(relevantGaps.map((g) => `${g.feature} (${g.severity})${g.workaround ? `: ${g.workaround}` : ''}`));
    }

    if (task.target?.setup_steps && task.target.setup_steps.length > 0) {
      doc.heading(3, 'Setup the human must do');
      doc.paragraph('Do not do these yourself. Tell the human they are needed before this task can be tested.');
      doc.list(task.target.setup_steps);
    }

    doc.heading(3, 'Done when');
    doc.list(task.flow.acceptance_criteria);
    if (task.flow.verification.length > 0) {
      doc.paragraph('Verify by writing or running a test that checks:');
      doc.list(task.flow.verification);
    }

    const references = [
      ...(task.target?.docs ?? []).map((url) => `[${url.replace(/^https?:\/\//, '')}](${url})`),
      ...(task.target?.examples ?? []).map((e) => `[telnyx-code-examples/${e.path}](https://github.com/team-telnyx/telnyx-code-examples/tree/main/${e.path})${e.description ? `: ${e.description}` : ''}`),
    ];
    if (references.length > 0) {
      doc.heading(3, 'References');
      doc.list(references);
    }
  }

  doc.heading(2, 'When you finish');
  doc.list(
    [
      'Run the project\'s test suite and fix failures caused by the migration.',
      'Summarise for the human: tasks completed, tasks skipped and why, open items still unresolved, and the setup steps they must do before testing with real traffic.',
    ],
    true,
  );
  return doc;
}
