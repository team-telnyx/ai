import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { money, type ReportFacts, type ReportProse } from './model.js';

export function templatesDir(): string {
  // src/report/ (tsx) or dist/report/ (built); templates/ sits at the package root.
  return join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'templates');
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Fills {{slot}} (escaped) and {{{slot}}} (pre-built HTML from this module)
 * placeholders. Every slot in the template must be provided, and every value
 * provided must be used, so template and code can't drift apart silently.
 */
export function fillTemplate(template: string, escaped: Record<string, string>, raw: Record<string, string>): string {
  const used = new Set<string>();
  const out = template.replace(/\{\{\{\s*(\w+)\s*\}\}\}|\{\{\s*(\w+)\s*\}\}/g, (_match, rawName: string | undefined, escName: string | undefined) => {
    if (rawName) {
      if (!(rawName in raw)) throw new Error(`template slot {{{${rawName}}}} has no value`);
      used.add(rawName);
      return raw[rawName];
    }
    const name = escName!;
    if (!(name in escaped)) throw new Error(`template slot {{${name}}} has no value`);
    used.add(name);
    return escapeHtml(escaped[name]);
  });
  const unused = [...Object.keys(escaped), ...Object.keys(raw)].filter((k) => !used.has(k));
  if (unused.length > 0) throw new Error(`values not used by the template: ${unused.join(', ')}`);
  return out;
}

function table(head: { text: string; num?: boolean }[], rows: { cells: string[]; total?: boolean }[]): string {
  const th = head.map((h) => `<th${h.num ? ' class="num"' : ''}>${escapeHtml(h.text)}</th>`).join('');
  const body = rows
    .map((row) => `<tr${row.total ? ' class="total"' : ''}>${row.cells.map((cell, i) => `<td${head[i]?.num ? ' class="num"' : ''}>${cell}</td>`).join('')}</tr>`)
    .join('');
  return `<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function savingPill(percent: number): string {
  if (percent > 0) return `<span class="pill good">${percent}% lower</span>`;
  if (percent < 0) return `<span class="pill bad">${Math.abs(percent)}% higher</span>`;
  return '<span class="pill neutral">Same</span>';
}

function kpis(facts: ReportFacts): string {
  const c = facts.costs;
  const cards: { value: string; label: string; good?: boolean }[] = [];
  if (c.hasUsage && c.monthlySavings > 0) {
    cards.push({ value: money(c.annualSavings, c.currency), label: `estimated yearly savings (${c.savingsPercent}%)${c.totalsIncludeBundled ? '*' : ''}`, good: true });
  } else if (c.rates.length > 0) {
    const better = c.rates.filter((r) => r.savingPercent > 0).length;
    cards.push({ value: `${better} of ${c.rates.length}`, label: 'unit prices lower on Telnyx', good: better > 0 });
  }
  cards.push({ value: String(facts.flowCount), label: `flow${facts.flowCount === 1 ? '' : 's'} to migrate` });
  cards.push({ value: facts.complexity, label: 'migration complexity' });
  cards.push({ value: String(facts.openItemCount), label: `decision${facts.openItemCount === 1 ? '' : 's'} needed` });
  return cards
    .map((k) => `<div class="kpi"><div class="kpi-value${k.good ? ' good' : ''}">${escapeHtml(k.value)}</div><div class="kpi-label">${escapeHtml(k.label)}</div></div>`)
    .join('');
}

function costTable(facts: ReportFacts): string {
  const c = facts.costs;
  const multiProvider = new Set([...c.lines.map((l) => l.provider), ...c.rates.map((r) => r.provider)]).size > 1;
  if (c.hasUsage) {
    const rows = c.lines.map((l) => ({
      cells: [
        escapeHtml(`${multiProvider ? `${l.label} · ${l.provider}` : l.label}${l.bundled ? '*' : ''}`),
        escapeHtml(`${l.quantity.toLocaleString('en-US')} ${l.quantity === 1 ? l.unit : l.unit.replace(/^(\w+)/, '$1s')}`),
        escapeHtml(money(l.current, c.currency)),
        escapeHtml(money(l.telnyx, c.currency)),
      ],
    }));
    rows.push({
      cells: [c.totalsIncludeBundled ? 'Monthly total*' : 'Monthly total', '', escapeHtml(money(c.monthlyCurrent, c.currency)), escapeHtml(money(c.monthlyTelnyx, c.currency))],
      total: true,
    } as { cells: string[]; total: boolean });
    const current = [...new Set(c.lines.map((l) => l.provider))].join(' + ');
    return table([{ text: 'Service' }, { text: 'Monthly volume', num: true }, { text: facts.providers.length > 2 ? 'Current cost' : `${current} cost`, num: true }, { text: 'Telnyx cost', num: true }], rows) + bundleFootnote(facts) + unpriced(facts);
  }
  if (c.rates.length === 0) return unpriced(facts);
  return (
    table(
      [{ text: 'Service' }, { text: 'Current price', num: true }, { text: 'Telnyx price', num: true }, { text: 'Difference' }],
      c.rates.map((r) => ({
        cells: [
          escapeHtml(`${r.label}${multiProvider ? ` · ${r.provider}` : ''}, per ${r.unit}${r.bundled ? '*' : ''}`),
          escapeHtml(money(r.current, c.currency, true)),
          escapeHtml(money(r.telnyx, c.currency, true)),
          savingPill(r.savingPercent),
        ],
      })),
    ) + bundleFootnote(facts) + unpriced(facts)
  );
}

function bundleFootnote(facts: ReportFacts): string {
  const notes = facts.costs.bundleNotes;
  if (notes.length === 0) return '';
  return `<p class="footnote"><em>* Voice AI platforms price differently, so these rows compare bundles rather than identical services. ${notes.map(escapeHtml).join(' ')} Compare all-in costs for your own call mix before deciding.</em></p>`;
}

function unpriced(facts: ReportFacts): string {
  if (facts.costs.unpriced.length === 0) return '';
  return `<p>Not included in the comparison: ${facts.costs.unpriced.map(escapeHtml).join('; ')}.</p>`;
}

function flowsTable(facts: ReportFacts): string {
  if (facts.flowTypes.length === 0) return '';
  return table(
    [{ text: 'Flow' }, { text: 'Today' }, { text: 'On Telnyx' }, { text: 'Count', num: true }],
    facts.flowTypes.map((f) => ({ cells: [escapeHtml(f.name), escapeHtml(f.providers.join(', ')), escapeHtml(f.telnyxProduct), String(f.count)] })),
  );
}

function phases(facts: ReportFacts): string {
  const messaging = facts.flowTypes.some((f) => f.id.startsWith('msg.'));
  const setup = [
    'Create a Telnyx account and API key',
    'Request number porting',
    ...(messaging ? ['Register messaging use cases (10DLC or toll-free)'] : []),
    ...facts.setupSteps,
  ].slice(0, 6);
  const build = facts.flowTypes.map((f) => `${f.name} → ${f.telnyxProduct}`).slice(0, 6);
  const items: [string, string[]][] = [
    ['Set up', setup],
    ['Build', ['Update authentication and webhook validation', ...build]],
    ['Test', ['Run the test suite', 'Test each flow with Telnyx test numbers', 'Confirm the decisions listed below']],
    ['Cut over', ['Move a low-risk number first', 'Move remaining traffic gradually', 'Keep the old provider until traffic runs cleanly']],
  ];
  return `<div class="phases">${items
    .map(([title, steps], i) => `<div class="phase"><span class="phase-num">${i + 1}</span><h3>${escapeHtml(title)}</h3><ul>${steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></div>`)
    .join('')}</div>`;
}

function risksList(facts: ReportFacts): string {
  if (facts.risks.length === 0) return '';
  return `<ul class="risks">${facts.risks.map((r) => `<li>${escapeHtml(r.replace(/`/g, ''))}</li>`).join('')}</ul>`;
}

function assumptions(facts: ReportFacts, aiModel?: string): string {
  const dates = facts.costs.pricedOn.map((p) => `${p.vendor}${p.verified_on ? ` (${p.verified_on})` : ''}`).join(', ');
  const parts = [
    '<p>Generated on your machine by <code>@telnyx/migrate</code>. No source code was sent to Telnyx.</p>',
    dates
      ? `<p>Costs use published US pay-as-you-go list prices checked on these dates: ${escapeHtml(dates)}. They exclude carrier pass-through fees and taxes, and your contracted rates may differ. Complexity is a relative rating, not a time estimate.</p>`
      : '<p>No pricing data was available for this comparison. Complexity is a relative rating, not a time estimate.</p>',
  ];
  if (aiModel) {
    parts.push(`<p class="ai-note">Summary text was written by ${escapeHtml(aiModel)} on Telnyx Inference from the facts in this report; every number was computed by the tool and checked against those facts.</p>`);
  }
  return parts.join('');
}

export interface RenderOptions {
  date: string;
  aiModel?: string;
}

export function renderReport(facts: ReportFacts, prose: ReportProse, options: RenderOptions): string {
  const template = readFileSync(join(templatesDir(), 'report.html'), 'utf8');
  const css = readFileSync(join(templatesDir(), 'report.css'), 'utf8');
  const from = facts.providers.join(' + ') || 'your current provider';
  return fillTemplate(
    template,
    {
      title: `Moving from ${from} to Telnyx`,
      subtitle: `${facts.flowCount} communications flow${facts.flowCount === 1 ? '' : 's'} analysed on ${options.date}. Prepared for engineering and business stakeholders.`,
      executive_summary: prose.executive_summary,
      savings: prose.savings,
      migration_overview: prose.migration_overview,
      effort: prose.effort,
      risks: prose.risks,
      developer_notes: prose.developer_notes,
    },
    {
      css,
      kpis: kpis(facts),
      cost_table: costTable(facts),
      flows_table: flowsTable(facts),
      phases: phases(facts),
      risks_list: risksList(facts),
      next_steps: `<ol class="steps">${prose.next_steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>`,
      assumptions: assumptions(facts, options.aiModel),
    },
  );
}
