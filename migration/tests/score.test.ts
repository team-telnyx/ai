import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FlowsDoc } from '../src/flows.js';
import { maxWeightAssignment, scoreClassification, scoreSet } from '../evals/score.js';

const golden: FlowsDoc = {
  schema_version: 1,
  flows: [
    { id: 'g1', flow: 'voice.inbound.ivr', competitor: 'twilio', summary: 'menu', locations: [{ path: 'a.js' }], parameters: { speechTimeout: 'auto', numDigits: 1, hints: null }, confidence: 'high' },
    { id: 'g2', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'sms', locations: [{ path: 'b.js' }], confidence: 'high' },
  ],
};

test('scoreSet computes precision, recall, missing and extra', () => {
  const score = scoreSet(['a', 'b', 'c'], ['b', 'c', 'd']);
  assert.equal(score.matched, 2);
  assert.equal(score.precision, 2 / 3);
  assert.equal(score.recall, 2 / 3);
  assert.deepEqual(score.missing, ['a']);
  assert.deepEqual(score.extra, ['d']);
  assert.equal(scoreSet([], []).recall, 1);
});

test('scoreClassification matches on flow, competitor and a shared file', () => {
  const score = scoreClassification(golden, {
    schema_version: 1,
    flows: [
      { id: 'c1', flow: 'voice.inbound.ivr', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js', start_line: 3 }, { path: 'z.js' }], parameters: { speech_timeout: 'AUTO', num_digits: 2, hints: 'x' }, confidence: 'high' },
      { id: 'c2', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'x', locations: [{ path: 'other.js' }], confidence: 'high' },
    ],
  });
  assert.equal(score.matched, 1);
  assert.equal(score.precision, 0.5);
  assert.equal(score.recall, 0.5);
  assert.equal(score.f1, 0.5);
  assert.equal(score.parameterRecall, 2 / 3, 'speechTimeout matches, numDigits value differs, hints only needs the key');
  assert.deepEqual(score.missing, ['twilio:msg.outbound.sms@b.js']);
  assert.deepEqual(score.extra, ['twilio:msg.outbound.sms@other.js']);
});

test('parameters on a missed golden flow count against parameter recall', () => {
  const golden: FlowsDoc = {
    schema_version: 1,
    flows: [{ id: 'g1', flow: 'verify.otp', competitor: 'twilio', summary: 'Codes.', locations: [{ path: 'auth/otp.py' }], parameters: { channel: 'sms' }, confidence: 'high' }],
  };
  assert.equal(scoreClassification(golden, { schema_version: 1, flows: [] }).parameterRecall, 0);
});

test('structured parameters are compared by content', () => {
  const doc = (overrides: unknown): FlowsDoc => ({
    schema_version: 1,
    flows: [{ id: 'g1', flow: 'voice.ai_agent', competitor: 'vapi', summary: 'Agent.', locations: [{ path: 'agent.ts' }], parameters: { assistantOverrides: overrides as never }, confidence: 'high' }],
  });
  const golden = doc({ model: { provider: 'openai' } });
  assert.equal(scoreClassification(golden, doc({ unrelated: true })).parameterRecall, 0);
  assert.equal(scoreClassification(golden, doc({ model: { provider: 'openai' } })).parameterRecall, 1);
});

test('flow matching does not depend on candidate order', () => {
  const flow = (id: string, paths: string[]) => ({ id, flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'x', locations: paths.map((path) => ({ path })), confidence: 'high' as const });
  const golden: FlowsDoc = { schema_version: 1, flows: [flow('g1', ['a.js']), flow('g2', ['b.js'])] };
  const one: FlowsDoc = { schema_version: 1, flows: [flow('c1', ['a.js', 'b.js']), flow('c2', ['a.js'])] };
  const other: FlowsDoc = { schema_version: 1, flows: [...one.flows].reverse() };
  assert.equal(scoreClassification(golden, one).f1, 1);
  assert.equal(scoreClassification(golden, other).f1, 1);
});

test('among maximum matchings, flow pairing keeps the most golden parameters', () => {
  const otp = (id: string, channel: string) => ({ id, flow: 'verify.otp', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], parameters: { channel }, confidence: 'high' as const });
  const doc: FlowsDoc = { schema_version: 1, flows: [otp('a', 'sms'), otp('b', 'email')] };
  const reversed: FlowsDoc = { schema_version: 1, flows: [...doc.flows].reverse() };
  assert.equal(scoreClassification(doc, doc).parameterRecall, 1);
  assert.equal(scoreClassification(doc, reversed).parameterRecall, 1);
  assert.equal(scoreClassification(doc, doc).f1, 1);
});

test('maxWeightAssignment finds the best assignment on small rectangular matrices', () => {
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % 4;
  const best = (w: number[][], row: number, taken: Set<number>): number => {
    if (row === w.length) return 0;
    let top = best(w, row + 1, taken);
    w[row].forEach((x, j) => {
      if (x > 0 && !taken.has(j)) top = Math.max(top, x + best(w, row + 1, new Set([...taken, j])));
    });
    return top;
  };
  for (let trial = 0; trial < 200; trial += 1) {
    const rows = 1 + (trial % 4);
    const cols = 1 + ((trial >> 2) % 4);
    const w = Array.from({ length: rows }, () => Array.from({ length: cols }, rand));
    const got = maxWeightAssignment(w);
    const cols_ = got.filter((j) => j !== undefined);
    assert.equal(new Set(cols_).size, cols_.length);
    assert.equal(got.reduce((sum: number, j, i) => sum + (j === undefined ? 0 : w[i][j]), 0), best(w, 0, new Set()));
  }
});

test('scoring a large document does not overflow the call stack', () => {
  const flows = Array.from({ length: 400 }, (_, i) => ({ id: `f${i}`, flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'x', locations: [{ path: `f${i}.js` }], confidence: 'high' as const }));
  const doc: FlowsDoc = { schema_version: 1, flows };
  assert.equal(scoreClassification(doc, doc).f1, 1);
});
