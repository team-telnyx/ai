import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { main } from '../src/cli.js';
import type { FlowsDoc } from '../src/flows.js';
import { defaultKnowledgeRoot } from '../src/knowledge.js';
import { buildPlan } from '../src/plan.js';
import { RATE_LABELS, estimateCosts, loadPricing, validateUsage } from '../src/pricing.js';
import { buildChatRequest, mergeAiProse, requestAiProse, unsupportedNumbers, type Fetch } from '../src/report/ai.js';
import { buildFacts, defaultProse } from '../src/report/model.js';
import { fillTemplate, renderReport } from '../src/report/render.js';
import { FIXTURE_KNOWLEDGE, fixtureKnowledge, prepareApp } from './helpers.js';

const knowledge = fixtureKnowledge();
const pricing = loadPricing(FIXTURE_KNOWLEDGE);

const flows: FlowsDoc = {
  schema_version: 1,
  flows: [
    { id: 'f1', flow: 'voice.inbound.ivr', competitor: 'twilio', summary: 'Support menu <script>alert(1)</script>', locations: [{ path: 'src/server.js', start_line: 7 }], confidence: 'low' },
    { id: 'f2', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'Order texts.', locations: [{ path: 'src/sms.js' }], confidence: 'high' },
  ],
};

function facts(usage?: Parameters<typeof estimateCosts>[3]) {
  const plan = buildPlan(flows, knowledge);
  return buildFacts(plan, estimateCosts(pricing, ['twilio'], ['voice.inbound.ivr', 'msg.outbound.sms'], usage));
}

test('pricing loads and estimates monthly costs from usage', () => {
  assert.deepEqual(pricing.problems, []);
  const costs = estimateCosts(pricing, ['twilio'], ['voice.inbound.ivr'], {
    twilio: { voice_inbound_local_per_min: 10000, sms_outbound_per_segment: 5000, recording_per_min: 100 },
  });
  assert.equal(costs.monthlyCompetitor, 126.5);
  assert.equal(costs.monthlyTelnyx, 55);
  assert.deepEqual(costs.unpriced.map((u) => u.key), ['recording_per_min']);
  assert.deepEqual(costs.rates.map((r) => r.key), ['voice_inbound_local_per_min'], 'unit comparison only covers rates the flows use');
  assert.equal(costs.rates[0].saving, 0.5882);
});

test('usage files are validated', () => {
  assert.deepEqual(validateUsage({ usage: { twilio: { sms_outbound_per_segment: 10 } } }).errors, []);
  const { errors } = validateUsage({ twilio: { sms_per_text: 10, voice_inbound_local_per_min: -1 } });
  assert.equal(errors.length, 2);
});

test('facts carry computed savings and complexity', () => {
  const f = facts({ twilio: { voice_inbound_local_per_min: 10000, sms_outbound_per_segment: 5000 } });
  assert.equal(f.costs.hasUsage, true);
  assert.equal(f.costs.monthlySavings, 71.5);
  assert.equal(f.costs.annualSavings, 858);
  assert.equal(f.costs.savingsPercent, 57);
  assert.equal(f.flowCount, 2);
  assert.ok(['Low', 'Medium', 'High'].includes(f.complexity));
});

test('the report fills every template slot and escapes text from the codebase', () => {
  const f = facts({ twilio: { voice_inbound_local_per_min: 10000 } });
  const html = renderReport(f, defaultProse(f), { date: '2026-12-07' });
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(!/\{\{/.test(html), 'no unfilled slots');
  assert.ok(html.includes('Moving from Twilio to Telnyx'));
  assert.ok(html.includes('--green: #00e3aa'), 'Telnyx styling is inlined');
  assert.ok(html.includes('$600.00'), 'yearly savings appear');
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('class="ai-note"'), 'no AI note without --ai');
});

test('without usage the report compares unit prices', () => {
  const f = facts();
  const html = renderReport(f, defaultProse(f), { date: '2026-12-07' });
  assert.ok(html.includes('59% lower'));
  assert.ok(html.includes('unit prices lower on Telnyx'));
});

test('fillTemplate rejects missing and unused slots', () => {
  assert.throws(() => fillTemplate('{{a}} {{{b}}}', { a: 'x' }, {}), /\{\{\{b\}\}\} has no value/);
  assert.throws(() => fillTemplate('{{a}}', { a: 'x', extra: 'y' }, {}), /not used by the template: extra/);
  assert.equal(fillTemplate('<p>{{a}}</p>{{{b}}}', { a: '<b>' }, { b: '<i>ok</i>' }), '<p>&lt;b&gt;</p><i>ok</i>');
});

test('the AI pass only keeps text whose numbers come from the facts', () => {
  const f = facts({ twilio: { voice_inbound_local_per_min: 10000, sms_outbound_per_segment: 5000 } });
  const defaults = defaultProse(f);
  assert.deepEqual(unsupportedNumbers('Saves $858 a year (57%), or $71.50 a month.', f), []);
  assert.deepEqual(unsupportedNumbers('Saves $2,000,000 and cuts latency by 40%.', f), ['2,000,000', '40']);

  const result = mergeAiProse(
    {
      executive_summary: 'Moving two flows from Twilio to Telnyx saves an estimated $858 a year at list prices, a 57% reduction.',
      savings: 'Telnyx is 10x cheaper and saves $9,999 every month for sure.',
      migration_overview: 'Short.',
      effort: '**Complexity** is low because both flows map directly onto Telnyx products.',
      risks: 'One flow was classified with low confidence and needs a person to confirm it.',
      next_steps: ['Create a Telnyx account', 'Port numbers', 'Run the agent prompt'],
      developer_notes: 'Run your coding agent against AGENT_PROMPT.md and review each task on a branch.',
    },
    defaults,
    f,
  );
  assert.ok(result.prose.executive_summary.includes('$858'));
  assert.equal(result.prose.savings, defaults.savings, 'invented numbers are rejected');
  assert.equal(result.prose.migration_overview, defaults.migration_overview, 'too short is rejected');
  assert.ok(result.prose.effort.startsWith('Complexity is low'), 'markdown is stripped');
  assert.deepEqual(result.prose.next_steps, ['Create a Telnyx account', 'Port numbers', 'Run the agent prompt']);
  assert.deepEqual(result.rejected.map((r) => r.split(':')[0]), ['savings', 'migration_overview']);
});

test('the AI request sends computed facts only, to Telnyx Inference with the given key', async () => {
  const f = facts();
  const request = buildChatRequest(f);
  assert.equal(request.url, 'https://api.telnyx.com/v2/ai/chat/completions');
  assert.equal(request.body.model, 'zai-org/GLM-5.3-Flash');
  const body = JSON.stringify(request.body);
  assert.ok(!body.includes('src/server.js'), 'file locations are not sent');
  assert.ok(!body.includes('Support menu'), 'classifier summaries are not sent');
  assert.match(body, /1 flow was classified with low confidence/);

  let seen: { url: string; headers: Record<string, string> } | undefined;
  const fakeFetch: Fetch = async (url, init) => {
    seen = { url, headers: init.headers };
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ choices: [{ message: { content: '```json\n{"executive_summary":"Two flows move from Twilio to Telnyx with low complexity overall."}\n```' } }] }),
    };
  };
  const result = await requestAiProse(f, defaultProse(f), { apiKey: 'KEY_TEST', fetch: fakeFetch });
  assert.equal(seen?.headers.Authorization, 'Bearer KEY_TEST');
  assert.equal(result.prose.executive_summary, 'Two flows move from Twilio to Telnyx with low complexity overall.');

  const failing: Fetch = async () => ({ ok: false, status: 401, text: async () => JSON.stringify({ errors: [{ detail: 'Authentication failed' }] }) });
  await assert.rejects(requestAiProse(f, defaultProse(f), { apiKey: 'bad', fetch: failing }), /HTTP 401: Authentication failed/);
});

test('open items that quote the codebase reach the AI pass only as counts', () => {
  const doc: FlowsDoc = {
    schema_version: 1,
    flows: [
      { id: 'f1', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'Order texts.', locations: [{ path: 'src/sms.js' }], confidence: 'high', parameters: { internalPromptXyz: 'SECRET-PROMPT-TEXT' } },
    ],
    unclassified: [{ competitor: 'twilio', description: 'Proprietary fraud scoring hook', locations: [{ path: 'src/fraud.js' }] }],
  };
  const plan = buildPlan(doc, knowledge);
  const f = buildFacts(plan, estimateCosts(pricing, ['twilio'], ['msg.outbound.sms']));
  assert.ok(f.risks.some((r) => r.includes('Proprietary fraud')), 'the local report keeps the detail');
  assert.ok(!f.risks.some((r) => r.includes('SECRET-PROMPT-TEXT')), 'parameter lookups are counted, not listed, in the executive report');
  assert.ok(f.risks.some((r) => /1 provider parameter has no entry/.test(r)));
  assert.equal(f.openItemCount, plan.openItems.length - 1, 'the parameter lookup is not a decision');
  assert.equal(f.parameterCheckCount, 1);
  const body = JSON.stringify(buildChatRequest(f).body);
  for (const leaked of ['SECRET-PROMPT-TEXT', 'internalPromptXyz', 'Proprietary fraud', 'shareableRisks']) {
    assert.ok(!body.includes(leaked), `${leaked} is not sent`);
  }
  assert.match(body, /1 provider parameter has no entry/);
  assert.match(body, /1 use of a provider matches no known flow type/);
});

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (t: string) => out.push(t), err: (t: string) => err.push(t) }, out, err };
}

function preparePlanned(): string {
  const root = prepareApp('twilio-node');
  writeFileSync(join(root, 'flows.json'), JSON.stringify(flows));
  return root;
}

test('report --ai needs a key, can print its request, and labels AI text', async () => {
  const root = preparePlanned();
  const base = ['report', '--root', root, '--flows', join(root, 'flows.json'), '--knowledge', FIXTURE_KNOWLEDGE];

  const noKey = capture();
  assert.equal(await main([...base, '--ai'], noKey.io, { env: {} }), 1);
  assert.ok(noKey.err[0].includes('TELNYX_API_KEY'));

  const printed = capture();
  assert.equal(await main([...base, '--ai', '--print-request'], printed.io, { env: {} }), 0);
  assert.ok(printed.out[0].startsWith('POST https://api.telnyx.com/v2/ai/chat/completions'));
  assert.ok(!printed.out[0].includes('KEY_'), 'the key is never printed');

  const usagePath = join(root, 'usage.json');
  writeFileSync(usagePath, JSON.stringify({ twilio: { voice_inbound_local_per_min: 10000 } }));
  const fakeFetch: Fetch = async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ choices: [{ message: { content: JSON.stringify({ executive_summary: 'Two flows move to Telnyx, saving an estimated $600 a year at list prices.' }) } }] }),
  });
  const ai = capture();
  assert.equal(await main([...base, '--usage', usagePath, '--ai'], ai.io, { env: { TELNYX_API_KEY: 'KEY_TEST' }, fetch: fakeFetch, today: () => '2026-12-07' }), 0, ai.err.join('\n'));
  const html = readFileSync(join(root, 'telnyx-migration', 'MIGRATION_REPORT.html'), 'utf8');
  assert.ok(html.includes('saving an estimated $600 a year'));
  assert.ok(html.includes('class="ai-note"'));
  assert.ok(ai.err.some((line) => line.includes('Kept the default text for savings')), 'missing sections fall back and are reported');
  assert.ok(existsSync(join(root, 'telnyx-migration', 'MIGRATION_REPORT.html')));
});

test('voice AI agent prices are compared with an asterisk and a footnote on what each covers', () => {
  const book = loadPricing(FIXTURE_KNOWLEDGE);
  book.vendors.get('telnyx')!.rates.ai_agent_per_min = { price: 0.05, includes: ['orchestration', 'speech_to_text', 'text_to_speech'] };
  book.vendors.get('twilio')!.rates.ai_agent_per_min = { price: 0.1, includes: ['orchestration'] };
  const costs = estimateCosts(book, ['twilio'], ['voice.ai_agent'], { twilio: { ai_agent_per_min: 1000 } });
  assert.equal(costs.lines.length, 1);
  assert.equal(costs.lines[0].bundled, true);
  assert.equal(costs.monthlyTelnyx, 50, 'bundled rates are still totalled');
  assert.deepEqual(costs.bundleNotes.map((n) => [n.vendor, n.excludes]), [
    ['telnyx', ['llm', 'telephony']],
    ['twilio', ['speech_to_text', 'text_to_speech', 'llm', 'telephony']],
  ]);

  const plan = buildPlan({ schema_version: 1, flows: [{ id: 'a', flow: 'voice.inbound.ivr', competitor: 'twilio', summary: 'Agent line.', locations: [{ path: 'a.js' }], confidence: 'high' }] }, knowledge);
  const f = buildFacts(plan, costs);
  assert.equal(f.costs.totalsIncludeBundled, true);
  assert.deepEqual(f.costs.bundleNotes, [
    'Telnyx Voice AI agent price: covers platform, speech-to-text and text-to-speech; excludes LLM and telephony, billed separately.',
    'Twilio Voice AI agent price: platform fee only; excludes speech-to-text, text-to-speech, LLM and telephony, billed separately.',
  ]);
  const html = renderReport(f, defaultProse(f), { date: '2026-12-07' });
  assert.ok(html.includes('Voice AI agent*'));
  assert.ok(html.includes('Monthly total*'));
  assert.ok(html.includes('estimated yearly savings (50%)*'));
  assert.ok(html.includes('<p class="footnote"><em>* Voice AI platforms price differently'));
  assert.ok(defaultProse(f).savings.includes('marked with an asterisk'));
});

test('bundled prices without an includes list are rejected', () => {
  const dir = mkdtempSync(join(tmpdir(), 'telnyx-migrate-pricing-'));
  cpSync(FIXTURE_KNOWLEDGE, dir, { recursive: true });
  writeFileSync(join(dir, 'pricing', 'vapi.yaml'), 'vendor: vapi\nrates:\n  ai_agent_per_min: { price: 0.05 }\n');
  const book = loadPricing(dir);
  assert.ok(book.problems.some((p) => p.includes('ai_agent_per_min.includes must list what the price covers')), book.problems.join('\n'));
  assert.equal(book.vendors.get('vapi')?.rates.ai_agent_per_min, undefined);
});

test('a real GLM-5.3-Flash reply passes the number guard intact', () => {
  const dir = join(FIXTURE_KNOWLEDGE, '..', 'ai');
  const realFacts = JSON.parse(readFileSync(join(dir, 'facts.json'), 'utf8'));
  const reply = JSON.parse(readFileSync(join(dir, 'reply.json'), 'utf8'));
  const result = mergeAiProse(reply, defaultProse(realFacts), realFacts);
  assert.deepEqual(result.rejected, []);
  assert.ok(result.prose.savings.includes('$3,301.20 per year'));
  assert.equal(result.prose.next_steps.length, 6);
});

test('a reply cut off while the model is still thinking gives a clear error', async () => {
  const f = facts();
  const truncated: Fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: null } }] }) });
  await assert.rejects(requestAiProse(f, defaultProse(f), { apiKey: 'k', fetch: truncated }), /whole token budget/);
});

test('usage units are pluralized from explicit forms', () => {
  const f = facts({ twilio: { sms_outbound_per_segment: 1000 } });
  const tts = RATE_LABELS.tts_per_1k_chars;
  f.costs.lines.push({ label: tts.label, provider: 'ElevenLabs', quantity: 2500, unit: tts.unit, units: tts.plural, current: 1, telnyx: 1, bundled: false });
  const html = renderReport(f, defaultProse(f), { date: '2026-12-07' });
  assert.ok(html.includes('2,500 × 1,000 characters') && !html.includes('1s,000'), 'no regex plural on "1,000 characters"');
  assert.ok(html.includes('1,000 segments'));
});

test('AI numbers are checked against the facts as sent, not the local open item text', () => {
  const doc: FlowsDoc = {
    schema_version: 1,
    flows: [{ id: 'f1', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'Order texts.', locations: [{ path: 'src/sms.js' }], confidence: 'high' }],
    unclassified: [{ competitor: 'twilio', description: 'Retry wrapper with a limit of 987654', locations: [{ path: 'src/retry.js' }] }],
  };
  const f = buildFacts(buildPlan(doc, knowledge), estimateCosts(pricing, ['twilio'], ['msg.outbound.sms']));
  assert.ok(f.risks.some((r) => r.includes('987654')));
  const reply = { risks: 'The code retries 987654 times, which the team should review before migrating.' };
  assert.match(mergeAiProse(reply, defaultProse(f), f).rejected.join('\n'), /risks: numbers not in the facts \(987654\)/);
});

test('per-unit comparisons are scoped to the flows each provider was classified for', () => {
  const real = loadPricing(defaultKnowledgeRoot());
  const costs = estimateCosts(real, ['twilio', 'vonage'], { twilio: ['voice.inbound.ivr'], vonage: ['msg.outbound.sms'] });
  const keys = (vendor: string) => costs.rates.filter((r) => r.competitor === vendor).map((r) => r.key);
  assert.ok(!keys('twilio').includes('sms_outbound_per_segment'), 'no Twilio SMS prices for a codebase that sends SMS through Vonage');
  assert.ok(keys('vonage').includes('sms_outbound_per_segment'));
  assert.ok(!keys('vonage').some((k) => k.startsWith('voice_')));
});
