import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateFlows, type FlowsDoc } from '../src/flows.js';
import { loadKnowledge } from '../src/knowledge.js';
import { buildPlan } from '../src/plan.js';
import { buildAgentPrompt } from '../src/render/agent-prompt.js';
import { toMarkdown } from '../src/render/document.js';
import { buildGuide } from '../src/render/guide.js';
import { fixtureKnowledge } from './helpers.js';

const knowledge = fixtureKnowledge();

function flows(): FlowsDoc {
  return {
    schema_version: 1,
    flows: [
      {
        id: 'f2',
        flow: 'msg.outbound.sms',
        competitor: 'twilio',
        summary: 'Sends order confirmations.',
        locations: [{ path: 'src/sms.js', start_line: 4, end_line: 9 }],
        confidence: 'low',
      },
      {
        id: 'f1',
        flow: 'voice.inbound.ivr',
        competitor: 'twilio',
        summary: 'Main menu with sales and support options.',
        locations: [{ path: 'src/server.js', start_line: 7, end_line: 12 }],
        constructs: ['<Gather>'],
        parameters: { speechTimeout: 'auto', speech_model: 'phone_call' },
        confidence: 'high',
      },
    ],
    unclassified: [
      { competitor: 'twilio', description: 'A batching wrapper.', locations: [{ path: 'src/batch.js' }] },
    ],
  };
}

test('validateFlows accepts a valid document', () => {
  assert.deepEqual(validateFlows(flows(), knowledge), []);
});

test('validateFlows reports precise errors', () => {
  const errors = validateFlows(
    {
      schema_version: 2,
      flows: [
        { id: 'a', flow: 'voice.unknown', competitor: 'nobody', summary: '', locations: [], confidence: 'sure' },
        { id: 'a', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'x', locations: [{ path: 'a', start_line: 0 }], confidence: 'high', parameters: { x: 'y'.repeat(5000) } },
      ],
    },
    knowledge,
  );
  const joined = errors.join('\n');
  for (const expected of [
    'schema_version: expected 1',
    'flows[0].flow: "voice.unknown" is not a known flow type',
    'flows[0].competitor: "nobody" is not a known competitor',
    'flows[0].summary',
    'flows[0].locations: expected at least one location',
    'flows[0].confidence',
    'flows[1].id: duplicate id "a"',
    'flows[1].locations[0].start_line',
    'flows[1].parameters.x',
  ]) {
    assert.ok(joined.includes(expected), `missing "${expected}" in:\n${joined}`);
  }
  assert.deepEqual(validateFlows('nope', knowledge), ['flows.json: expected a JSON object']);
});

test('validateFlows rejects notes that are not strings', () => {
  for (const notes of [['a', 'b'], { text: 'x' }, 3]) {
    const doc = flows();
    (doc.flows[0] as unknown as Record<string, unknown>).notes = notes;
    assert.deepEqual(validateFlows(doc, knowledge), ['flows[0].notes: expected a string']);
  }
});

test('buildPlan orders platform tasks first and adds implicit platform work', () => {
  const plan = buildPlan(flows(), knowledge);
  assert.deepEqual(
    plan.tasks.map((t) => t.flow.id),
    ['platform.auth', 'platform.webhook_security', 'platform.webhook_payload', 'platform.numbers', 'voice.inbound.ivr', 'msg.outbound.sms'],
  );
  assert.ok(plan.tasks.slice(0, 4).every((t) => t.implicit));
  assert.deepEqual(plan.tasks.map((t) => t.number), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(plan.providers, [{ id: 'twilio', name: 'Twilio' }]);
});

test('buildPlan maps parameters and raises open items for what it cannot map', () => {
  const plan = buildPlan(flows(), knowledge);
  const ivr = plan.tasks.find((t) => t.flow.id === 'voice.inbound.ivr')!;
  assert.deepEqual(
    ivr.instances[0].parameters.map((p) => [p.name, p.telnyx]),
    [['speechTimeout', 'speechTimeout'], ['speech_model', undefined]],
  );
  assert.equal(ivr.knownDifferences[0].competitor, 'finishOnKey');
  const kinds = plan.openItems.map((i) => i.kind);
  assert.deepEqual(kinds, ['blocker_gap', 'unclassified', 'low_confidence', 'unmapped_parameter', 'missing_mapping', 'missing_target', 'missing_target', 'missing_target', 'missing_target']);
  assert.ok(plan.openItems[0].text.includes('Enhanced speech model'));
});

test('buildPlan is deterministic regardless of input order', () => {
  const reversed = flows();
  reversed.flows.reverse();
  assert.deepEqual(buildPlan(flows(), knowledge), buildPlan(reversed, knowledge));
});

test('guide and agent prompt render the plan in both formats', () => {
  const plan = buildPlan(flows(), knowledge);
  const guide = toMarkdown(buildGuide(plan));
  assert.ok(guide.startsWith('# Migration guide: Twilio to Telnyx'));
  assert.ok(guide.includes('**2 flows**'));
  assert.ok(guide.includes('Create a TeXML application.'));
  assert.ok(guide.includes('`src/server.js:7-12`'));

  const prompt = toMarkdown(buildAgentPrompt(plan));
  assert.ok(prompt.includes('## Task 5: Inbound IVR (`voice.inbound.ivr`)'));
  assert.ok(prompt.includes('`telnyx-texml-javascript`'));
  assert.ok(prompt.includes('| `speech_model` | `"phone_call"` | Unknown: check the docs |'));
  assert.ok(prompt.includes('**Low confidence: confirm with the human first.**'));
  assert.ok(prompt.includes('```javascript'));
  assert.ok(prompt.includes('```python'), 'without inventory languages, every snippet is included');
});

test('agent prompt keeps only snippets for languages found in the scan', () => {
  const plan = buildPlan(flows(), knowledge, {
    schema_version: 1,
    tool: { name: '@telnyx/migrate', version: 'test' },
    providers: [],
    files: [{ path: 'app.py', language: 'python', competitors: ['twilio'], signals: [] }],
    stats: { files_scanned: 1, files_skipped: 0 },
  });
  const prompt = toMarkdown(buildAgentPrompt(plan));
  assert.ok(prompt.includes('```python'));
  assert.ok(!prompt.includes('```javascript'));
});

test('low-confidence platform flows raise no decision, since every plan has those tasks', () => {
  const doc: FlowsDoc = {
    schema_version: 1,
    flows: [
      { id: 'p1', flow: 'platform.numbers', competitor: 'twilio', summary: 'Sender number from an env var.', locations: [{ path: 'config.py' }], confidence: 'low' },
      { id: 'f1', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'Sends alerts.', locations: [{ path: 'sms.py' }], confidence: 'low' },
    ],
  };
  const lowConfidence = buildPlan(doc, knowledge).openItems.filter((i) => i.kind === 'low_confidence');
  assert.deepEqual(lowConfidence.map((i) => i.text.match(/Flow (\w+)/)?.[1]), ['f1']);
});

test('an unmapped parameter used by several flows becomes one open item', () => {
  const doc: FlowsDoc = {
    schema_version: 1,
    flows: ['a', 'b', 'c'].map((id, i) => ({
      id,
      flow: 'msg.outbound.sms',
      competitor: 'twilio',
      summary: 'Sends alerts.',
      locations: [{ path: `sms${i}.py` }],
      parameters: { madeUpOption: i === 2 ? null : `v${i}` },
      confidence: 'high',
    })),
  };
  const items = buildPlan(doc, knowledge).openItems.filter((i) => i.kind === 'unmapped_parameter');
  assert.equal(items.length, 1);
  assert.match(items[0].text, /`madeUpOption` \(values "v0", "v1"\) in flows a .*, b .*, c /);
  assert.deepEqual(items[0].locations?.map((l) => l.path), ['sms0.py', 'sms1.py', 'sms2.py']);
});

test('structured provider parameters keep their JSON value; huge payloads are refused', () => {
  const doc = (value: unknown): unknown => ({
    schema_version: 1,
    flows: [{ id: 'f1', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], confidence: 'high', parameters: { assistantOverrides: value } }],
  });
  assert.deepEqual(validateFlows(doc({ variableValues: { name: null }, firstMessage: 'Hi' }), knowledge), []);
  assert.deepEqual(validateFlows(doc(['a', 'b']), knowledge), []);
  assert.match(validateFlows(doc('x'.repeat(5000)), knowledge)[0], /too long/);
});

test('a known difference counts when the flow\'s own code reads the field, even if the construct is named differently', async () => {
  const { loadKnowledge } = await import('../src/knowledge.js');
  const real = loadKnowledge();
  const doc: FlowsDoc = {
    schema_version: 1,
    flows: [{ id: 's1', flow: 'voice.media_stream', competitor: 'twilio', summary: 'Streams call audio to a model.', locations: [{ path: 'src/session.ts' }], constructs: ['Media Streams WebSocket messages'], confidence: 'high' }],
  };
  const unset = (plan: ReturnType<typeof buildPlan>) =>
    plan.tasks.find((t) => t.flow.id === 'voice.media_stream')!.unsetDifferences.map((d) => d.competitor);
  assert.ok(!unset(buildPlan(doc, real)).includes('media.timestamp'));
  const withCode = buildPlan(doc, real, undefined, { readSource: (p) => (p === 'src/session.ts' ? 'last = msg.media.timestamp;' : undefined) });
  assert.ok(unset(withCode).includes('media.timestamp'));
});

test('value-qualified mappings follow the recorded value, and a supported value proves no blocker', () => {
  const real = loadKnowledge();
  const verify = (channel: string): FlowsDoc => ({
    schema_version: 1,
    flows: [{ id: 'v1', flow: 'verify.otp', competitor: 'twilio', summary: 'One-time codes.', locations: [{ path: 'auth/otp.py' }], parameters: { channel }, confidence: 'high' }],
  });
  const row = (plan: ReturnType<typeof buildPlan>) => plan.tasks.flatMap((t) => t.instances).flatMap((i) => i.parameters).find((p) => p.name === 'channel')!;
  const blockers = (plan: ReturnType<typeof buildPlan>) => plan.openItems.filter((i) => i.kind === 'blocker_gap');

  const sms = buildPlan(verify('sms'), real);
  assert.match(String(row(sms).telnyx), /verifications\/sms/);
  assert.equal(blockers(sms).length, 0, 'an SMS-only flow does not rely on email, TOTP or Push');

  const email = buildPlan(verify('email'), real);
  assert.equal(row(email).telnyx, null, 'email has no Telnyx equivalent');
  assert.equal(blockers(email).length, 1);
});

test('classifier notes reach the agent prompt and the guide', () => {
  const doc: FlowsDoc = {
    schema_version: 1,
    flows: [{ id: 'f1', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'Order texts.', locations: [{ path: 'src/sms.js' }], confidence: 'high', notes: 'Must stay under 1 message per second per number.' }],
  };
  const plan = buildPlan(doc, knowledge);
  assert.match(toMarkdown(buildAgentPrompt(plan)), /Notes: Must stay under 1 message per second/);
  assert.match(toMarkdown(buildGuide(plan)), /Notes: Must stay under 1 message per second/);
});

test('unmapped parameters are a developer checklist, not decisions', () => {
  const doc = flows();
  doc.flows[1].parameters = { ...doc.flows[1].parameters, madeUpParam: 3 };
  const plan = buildPlan(doc, knowledge);
  const guide = toMarkdown(buildGuide(plan));
  const decisions = guide.split('## Decisions needed')[1]?.split('\n## ')[0] ?? '';
  const checks = guide.split('## Parameters to check')[1]?.split('\n## ')[0] ?? '';
  assert.ok(!decisions.includes('madeUpParam'), 'not listed as a decision');
  assert.match(checks, /### Inbound IVR\n[\s\S]*Twilio `madeUpParam` \(`src\/server\.js:7-12`\)/);
  const prompt = toMarkdown(buildAgentPrompt(plan));
  const lookups = prompt.split('## Parameters to look up')[1]?.split('\n## ')[0] ?? '';
  assert.match(lookups, /madeUpParam/);
  assert.ok(!(prompt.split('## Open items')[1]?.split('\n## ')[0] ?? '').includes('madeUpParam'));
});

test('the skills list keeps the variants for the repo languages', async () => {
  const { skillsFor } = await import('../src/render/agent-prompt.js');
  const all = ['telnyx-voice-go', 'telnyx-voice-javascript', 'telnyx-voice-python', 'telnyx-voice-ruby', 'telnyx-voice-java', 'telnyx-ai-inference-curl', 'telnyx-ai-inference-go',
    'telnyx-webrtc-client-js', 'telnyx-webrtc-client-ios', 'telnyx-webrtc-client-android', 'telnyx-webrtc-client-flutter', 'telnyx-webrtc-client-react-native', 'telnyx-stt-python', 'telnyx-twilio-migration'];
  assert.deepEqual(skillsFor(all, ['javascript', 'python']), [
    'telnyx-ai-inference-curl', 'telnyx-stt-python', 'telnyx-twilio-migration', 'telnyx-voice-javascript', 'telnyx-voice-python',
    'telnyx-webrtc-client-js', 'telnyx-webrtc-client-react-native',
  ]);
  assert.deepEqual(skillsFor(all, ['swift']).filter((s) => s.startsWith('telnyx-webrtc')), ['telnyx-webrtc-client-ios']);
  assert.ok(skillsFor(all, ['csharp']).includes('telnyx-voice-go'), 'no matching variant: keep the family');
  assert.equal(skillsFor(all, []).length, all.length);
});

test('the WebRTC client snippet names the browser global for script-tag apps (shipped knowledge)', async () => {
  const { defaultKnowledgeRoot, loadKnowledge } = await import('../src/knowledge.js');
  const shipped = loadKnowledge(defaultKnowledgeRoot());
  const plan = buildPlan({ schema_version: 1, flows: [{ id: 'f1', flow: 'voice.webrtc_client', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], confidence: 'high' }] }, shipped);
  assert.match(toMarkdown(buildAgentPrompt(plan)), /window\.TelnyxWebRTC/);
});

test('SETUP.md lists free configuration commands for the flows found, and nothing paid', async () => {
  const { buildSetup, resourcesFor } = await import('../src/render/setup.js');
  assert.deepEqual(resourcesFor(['voice.inbound.ivr', 'msg.outbound.sms']), ['ovp', 'texml', 'messaging_profile']);
  assert.deepEqual(resourcesFor(['voice.webrtc_client']), ['ovp', 'credential_connection', 'telephony_credential']);
  assert.deepEqual(resourcesFor(['lookup.number']), []);
  const setup = toMarkdown(buildSetup(buildPlan(flows(), knowledge))!);
  assert.match(setup, /telnyx texml-applications create/);
  assert.match(setup, /telnyx messaging-profiles create/);
  assert.match(setup, /--outbound "\{outbound_voice_profile_id: \$OVP_ID\}"/);
  assert.ok(!/number-orders|porting-orders|10dlc/i.test(setup.split('## Needs a person')[0]), 'no paid or regulatory commands');
  assert.match(setup, /## Needs a person[\s\S]*Buy or port[\s\S]*10DLC/);
  assert.match(setup, /## Undo[\s\S]*telnyx messaging-profiles delete --messaging-profile-id/);
  assert.match(setup, /echo "TELNYX_TEXML_APP_ID=\$TEXML_APP_ID"/, 'the name the TeXML snippets read');
  assert.match(setup, /echo "TELNYX_CONNECTION_ID=\$TEXML_APP_ID"/, 'number routing goes to the TeXML app');
  const webrtc = { ...buildPlan(flows(), knowledge), tasks: ['voice.inbound.ivr', 'voice.webrtc_client'].map((id) => ({ flow: { id }, implicit: false })) } as unknown as Parameters<typeof buildSetup>[0];
  const both = toMarkdown(buildSetup(webrtc)!);
  assert.match(both, /echo "TELNYX_CONNECTION_ID=\$CREDENTIAL_CONNECTION_ID"/, 'the WebRTC snippets read TELNYX_CONNECTION_ID');
  assert.match(both, /Route inbound numbers to the application/);
  // Each webhook is its own full URL, since the migrated routes differ per handler; the script refuses placeholders.
  assert.ok(!setup.includes('WEBHOOK_BASE_URL'));
  assert.match(setup, /VOICE_URL="https:\/\/example\.com\/CHANGE-ME"/);
  assert.match(setup, /MESSAGING_WEBHOOK_URL="https:\/\/example\.com\/CHANGE-ME"/);
  assert.match(setup, /case "\$VOICE_URL" in \*CHANGE-ME\*\) echo "Set VOICE_URL first" >&2; exit 1;; esac/);
  assert.match(setup, /--voice-url "\$VOICE_URL"/);
  for (const line of setup.split('\n').filter((l) => /^[A-Z_]+=".*#/.test(l))) assert.match(line, /" +# /, `comment separated from the value: ${line}`);
  const lookupOnly = { ...buildPlan(flows(), knowledge), tasks: [{ flow: { id: 'lookup.number' }, implicit: false }] } as unknown as Parameters<typeof buildSetup>[0];
  assert.equal(buildSetup(lookupOnly), undefined, 'no SETUP.md when no flow needs configuration');
});
