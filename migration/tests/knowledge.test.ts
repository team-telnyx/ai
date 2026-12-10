import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadKnowledge, mappingsFor } from '../src/knowledge.js';
import { FIXTURE_KNOWLEDGE, fixtureKnowledge } from './helpers.js';

test('the shipped knowledge base loads without problems', () => {
  const knowledge = loadKnowledge();
  assert.deepEqual(knowledge.problems, []);
  assert.ok(knowledge.flows.length >= 10, 'expected the starter flow types');
  for (const flow of knowledge.flows) {
    assert.ok(flow.acceptance_criteria.length > 0, `${flow.id} needs acceptance criteria`);
    assert.ok(flow.verification.length > 0, `${flow.id} needs verification steps`);
  }
});

test('fixture knowledge loads and indexes mappings', () => {
  const knowledge = fixtureKnowledge();
  assert.deepEqual(knowledge.problems, []);
  assert.equal(knowledge.competitorById.get('twilio')?.detection.display_name, 'Twilio');
  assert.equal(mappingsFor(knowledge, 'twilio', 'voice.inbound.ivr').length, 1);
  assert.equal(mappingsFor(knowledge, 'twilio', 'msg.outbound.sms').length, 0);
  assert.equal(knowledge.telnyx.get('voice.inbound.ivr')?.recommended.product, 'TeXML');
});

test('loader reports unknown flows, bad regexes and mismatched names', () => {
  const dir = mkdtempSync(join(tmpdir(), 'telnyx-migrate-knowledge-'));
  cpSync(FIXTURE_KNOWLEDGE, dir, { recursive: true });
  writeFileSync(
    join(dir, 'competitors', 'twilio', 'extra.yaml'),
    'competitor: twilio\nproduct: extra\ndisplay_name: Extra\nmappings:\n  - flow: voice.not_a_flow\n',
  );
  writeFileSync(
    join(dir, 'competitors', 'twilio', 'detection.yaml'),
    'competitor: twilio\ndisplay_name: Twilio\nenv_vars: ["(unclosed"]\n',
  );
  writeFileSync(join(dir, 'telnyx', 'wrong-name.yaml'), 'flow: msg.outbound.sms\nrecommended:\n  product: Messaging API\n');
  const knowledge = loadKnowledge(dir);
  assert.ok(knowledge.problems.some((p) => p.includes('unknown flow "voice.not_a_flow"')), knowledge.problems.join('\n'));
  assert.ok(knowledge.problems.some((p) => p.includes('invalid regex')), knowledge.problems.join('\n'));
  assert.ok(knowledge.problems.some((p) => p.includes('file name should be msg.outbound.sms.yaml')), knowledge.problems.join('\n'));
});
