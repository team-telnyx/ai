import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FlowsDoc } from '../src/flows.js';
import type { Knowledge } from '../src/knowledge.js';
import { buildPlan, constructOwners, parameterKeys } from '../src/plan.js';
import { fixtureKnowledge } from './helpers.js';

test('parameterKeys understands the naming styles used in knowledge files', () => {
  assert.deepEqual(parameterKeys('Gather@speechTimeout'), [{ full: 'gatherspeechtimeout', attribute: 'speechtimeout', owner: 'gather', ownerLast: 'gather' }]);
  assert.deepEqual(parameterKeys('customer.number'), [{ full: 'customernumber', attribute: 'number', owner: 'customer', ownerLast: 'customer' }]);
  assert.deepEqual(parameterKeys('endsIn / localVanity').map((k) => k.full), ['endsin', 'localvanity']);
  assert.deepEqual(parameterKeys('assistantId (Vapi id)').map((k) => k.full), ['assistantid']);
  assert.deepEqual(parameterKeys('Gather nested verbs (Say, Play)'), [], 'descriptions are not parameter names');
  assert.deepEqual(parameterKeys('Channel=sms / call / whatsapp').map((k) => k.full), ['channel'], 'values after = are not names');
  assert.deepEqual(parameterKeys('Service CodeLength'), [{ full: 'servicecodelength', attribute: 'codelength', owner: 'service', ownerLast: 'service' }]);
  assert.deepEqual(parameterKeys('Fields=line_type_intelligence').map((k) => k.attribute), ['fields']);
  assert.deepEqual(parameterKeys('Record / RecordingChannels / RecordingStatusCallback*').map((k) => k.full), ['record', 'recordingchannels', 'recordingstatuscallback']);
  assert.deepEqual(parameterKeys('VerificationCheck To + Code').map((k) => k.full), ['verificationcheckto', 'code']);
  assert.deepEqual(parameterKeys('GET /v2/PhoneNumbers/{PhoneNumber}'), []);
});

function knowledgeWithDialAndGather(): Knowledge {
  const knowledge = fixtureKnowledge();
  const twilio = knowledge.competitorById.get('twilio')!;
  twilio.products[0].mappings = [
    {
      flow: 'voice.inbound.ivr',
      parameters: [
        { competitor: 'Gather@timeout', telnyx: 'Gather@timeout', difference: null },
        { competitor: 'Dial@timeout', telnyx: 'Dial@timeout', difference: 'Dial timeout differs.' },
        { competitor: 'Gather@speechTimeout', telnyx: 'speechTimeout', difference: null },
      ],
    },
  ];
  return knowledge;
}

test('the planner matches bare names to Verb@attribute entries, preferring verbs the flow uses', () => {
  const knowledge = knowledgeWithDialAndGather();
  const doc = (constructs: string[]): FlowsDoc => ({
    schema_version: 1,
    flows: [{ id: 'f1', flow: 'voice.inbound.ivr', competitor: 'twilio', summary: 'menu', locations: [{ path: 'a.js' }], constructs, parameters: { timeout: 20, speech_timeout: 'auto' }, confidence: 'high' }],
  });
  const rows = (constructs: string[]) => buildPlan(doc(constructs), knowledge).tasks.find((t) => t.flow.id === 'voice.inbound.ivr')!.instances[0].parameters;
  assert.deepEqual(rows(['<Dial>']).map((p) => [p.name, p.telnyx]), [['speech_timeout', 'speechTimeout'], ['timeout', 'Dial@timeout']]);
  assert.deepEqual(rows(['<Gather>']).map((p) => [p.name, p.telnyx]), [['speech_timeout', 'speechTimeout'], ['timeout', 'Gather@timeout']]);
});

test('the planner falls back to the same competitor\'s other flows', () => {
  const knowledge = knowledgeWithDialAndGather();
  const plan = buildPlan(
    {
      schema_version: 1,
      flows: [{ id: 'f1', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], constructs: ['<Dial>'], parameters: { timeout: 5 }, confidence: 'high' }],
    },
    knowledge,
  );
  const sms = plan.tasks.find((t) => t.flow.id === 'msg.outbound.sms')!;
  assert.equal(sms.instances[0].parameters[0].telnyx, 'Dial@timeout');

  // Without a construct from that area, a generic name stays unmapped instead of matching another product.
  const bare = buildPlan(
    { schema_version: 1, flows: [{ id: 'f1', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], parameters: { timeout: 5 }, confidence: 'high' }] },
    knowledge,
  );
  assert.equal(bare.tasks.find((t) => t.flow.id === 'msg.outbound.sms')!.instances[0].parameters[0].telnyx, undefined);
  assert.ok(bare.openItems.some((i) => i.kind === 'unmapped_parameter' && i.text.includes('`timeout`')));
});

test('blocker gaps become decisions only when the flow uses the feature', () => {
  const knowledge = fixtureKnowledge();
  knowledge.competitorById.get('twilio')!.products[0].mappings = [
    { flow: 'voice.inbound.ivr', gaps: [{ feature: '<Dial><Client> (Voice SDK users)', severity: 'blocker', workaround: 'Use SIP credentials.' }] },
  ];
  const blockers = (constructs: string[]) =>
    buildPlan(
      { schema_version: 1, flows: [{ id: 'f1', flow: 'voice.inbound.ivr', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], constructs, confidence: 'high' }] },
      knowledge,
    ).openItems.filter((i) => i.kind === 'blocker_gap').length;
  assert.equal(blockers(['<Dial>', '<Number>']), 0);
  assert.equal(blockers(['<Dial>', '<Client>']), 1);
  assert.equal(blockers([]), 0);
});

test('a gap listing markup alternatives applies when the flow uses any one of them', () => {
  const knowledge = fixtureKnowledge();
  knowledge.competitorById.get('twilio')!.products[0].mappings = [
    { flow: 'voice.inbound.ivr', gaps: [{ feature: '<Dial><Application> and <Dial><WhatsApp>', severity: 'blocker', workaround: 'Redirect.' }] },
  ];
  const blockers = (constructs: string[]) =>
    buildPlan(
      { schema_version: 1, flows: [{ id: 'f1', flow: 'voice.inbound.ivr', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], constructs, confidence: 'high' }] },
      knowledge,
    ).openItems.filter((i) => i.kind === 'blocker_gap').length;
  assert.equal(blockers(['<Dial>', '<Application>']), 1);
  assert.equal(blockers(['<Dial>', '<WhatsApp>']), 1);
  assert.equal(blockers(['<Dial>', '<Number>']), 0);
  assert.equal(blockers(['<Application>']), 0);
});

test('a trailing .* in a knowledge name matches every field under that owner', () => {
  assert.deepEqual(parameterKeys('start.customParameters.*')[0].prefixes, ['startcustomparameters', 'customparameters']);
  assert.deepEqual(parameterKeys('Service Totp.*')[0].prefixes, ['totp'], 'words before the path are not part of the owner');
  const knowledge = fixtureKnowledge();
  knowledge.competitorById.get('twilio')!.products[0].mappings = [
    { flow: 'voice.inbound.ivr', parameters: [{ competitor: 'start.customParameters.*', telnyx: 'start.custom_parameters.*', difference: null }] },
  ];
  const plan = buildPlan(
    {
      schema_version: 1,
      flows: [{
        id: 'f1', flow: 'voice.inbound.ivr', competitor: 'twilio', summary: 'Streams audio.', locations: [{ path: 'a.js' }], confidence: 'high',
        parameters: { 'start.customParameters.callerId': null, 'customParameters.prompt': null, customParametersX: null, 'myCustomParameters.x': null },
      }],
    },
    knowledge,
  );
  const rows = plan.tasks.find((t) => t.flow.id === 'voice.inbound.ivr')!.instances[0].parameters;
  assert.deepEqual(rows.map((r) => [r.name, r.telnyx ?? null]), [
    ['customParameters.prompt', 'start.custom_parameters.*'],
    ['customParametersX', null],
    ['myCustomParameters.x', null],
    ['start.customParameters.callerId', 'start.custom_parameters.*'],
  ]);
});

test('the fallback to other flows prefers the same product area', () => {
  const knowledge = fixtureKnowledge();
  knowledge.competitorById.get('twilio')!.products[0].mappings = [
    { flow: 'voice.inbound.ivr', parameters: [{ competitor: 'StatusCallback', telnyx: null, difference: 'voice row' }] },
    { flow: 'platform.auth', parameters: [{ competitor: 'StatusCallback', telnyx: 'webhook_url', difference: null }] },
  ];
  const plan = buildPlan(
    { schema_version: 1, flows: [{ id: 'f1', flow: 'platform.webhook_payload', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.py' }], confidence: 'high', parameters: { StatusCallback: null } }] },
    knowledge,
  );
  assert.equal(plan.tasks.find((t) => t.flow.id === 'platform.webhook_payload')!.instances[0].parameters[0].telnyx, 'webhook_url');
});

test('an explicitly owned parameter is not matched to another verb the flow uses', () => {
  const knowledge = fixtureKnowledge();
  knowledge.competitorById.get('twilio')!.products[0].mappings = [
    { flow: 'voice.inbound.ivr', parameters: [{ competitor: 'Gather@method', telnyx: null, difference: 'No Telnyx equivalent.' }] },
    { flow: 'voice.inbound.forward', parameters: [{ competitor: 'Dial@method', telnyx: 'Dial@method', difference: null }] },
  ];
  const plan = buildPlan(
    { schema_version: 1, flows: [{ id: 'f1', flow: 'voice.inbound.ivr', competitor: 'twilio', summary: 'menu', locations: [{ path: 'a.js' }], constructs: ['<Gather>', '<Dial>'], parameters: { 'Dial@method': 'GET' }, confidence: 'high' }] },
    knowledge,
  );
  assert.equal(plan.tasks.find((t) => t.flow.id === 'voice.inbound.ivr')!.instances[0].parameters[0].telnyx, 'Dial@method');
});

test('Dial and Record callback attributes match by their full names (shipped knowledge)', async () => {
  const { defaultKnowledgeRoot, loadKnowledge } = await import('../src/knowledge.js');
  const shipped = loadKnowledge(defaultKnowledgeRoot());
  const target = (competitor: string, flow: string, construct: string, parameters: Record<string, string>) =>
    buildPlan({ schema_version: 1, flows: [{ id: 'f1', flow, competitor, summary: 'x', locations: [{ path: 'a.js' }], constructs: [construct], parameters, confidence: 'high' }] }, shipped)
      .tasks.find((t) => t.flow.id === flow)!.instances[0].parameters.map((p) => [p.name, p.telnyx?.split(' / ').find((n) => n.endsWith(`@${p.name}`)) ?? p.telnyx]);
  for (const vendor of ['twilio', 'signalwire']) {
    assert.deepEqual(target(vendor, 'voice.inbound.forward', '<Dial>', { method: 'GET', recordingStatusCallbackMethod: 'GET', recordingStatusCallbackEvent: 'completed' }), [
      ['method', 'Dial@method'],
      ['recordingStatusCallbackEvent', 'Dial@recordingStatusCallbackEvent'],
      ['recordingStatusCallbackMethod', 'Dial@recordingStatusCallbackMethod'],
    ], vendor);
  }
  for (const vendor of ['twilio', 'signalwire']) {
    const [method, event] = target(vendor, 'voice.recording', '<Record>', { method: 'GET', recordingStatusCallbackEvent: 'completed' });
    assert.ok(method[1] && !method[1].includes('recordingStatusCallback'), `${vendor}: Record method maps to the action method, got ${method[1]}`);
    assert.deepEqual(event, ['recordingStatusCallbackEvent', 'Record@recordingStatusCallbackEvent'], vendor);
  }
});

test('bare attributes after Element@attribute belong to that element', () => {
  assert.deepEqual(parameterKeys('Conference@muted / beep').map((k) => [k.full, k.owner]), [['conferencemuted', 'conference'], ['conferencebeep', 'conference']]);
  assert.deepEqual(parameterKeys('Stream@authorizationBearerToken / stream.authorization_bearer_token').map((k) => k.full), ['streamauthorizationbearertoken', 'streamauthorizationbearertoken']);
  assert.deepEqual(parameterKeys('endsIn / localVanity').map((k) => k.owner), ['', ''], 'no element, no owner');
});

test('a comma-separated or list value resolves each value-qualified entry (shipped knowledge)', async () => {
  const { defaultKnowledgeRoot, loadKnowledge } = await import('../src/knowledge.js');
  const shipped = loadKnowledge(defaultKnowledgeRoot());
  const plan = (fields: string | string[]) =>
    buildPlan({ schema_version: 1, flows: [{ id: 'f1', flow: 'lookup.number', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], parameters: { fields }, confidence: 'high' }] }, shipped);
  const rows = (fields: string | string[]) => plan(fields).tasks.find((t) => t.flow.id === 'lookup.number')!.instances[0].parameters.map((p) => [p.value, p.telnyx]);
  assert.deepEqual(rows('line_type_intelligence,caller_name'), [['line_type_intelligence', 'type=carrier'], ['caller_name', 'type=caller-name']]);
  assert.deepEqual(rows(['caller_name', 'sim_swap']), [['caller_name', 'type=caller-name'], ['sim_swap', null]]);
  // A package no entry covers is unmapped, not presented as another package's translation.
  assert.deepEqual(rows('line_type_intelligence,made_up_package'), [['line_type_intelligence', 'type=carrier'], ['made_up_package', undefined]]);
  assert.ok(plan('line_type_intelligence,made_up_package').openItems.some((i) => i.kind === 'unmapped_parameter' && i.text.includes('made_up_package')));
  // A selected unsupported package proves the blocker gap; supported packages alone don't.
  const blockers = (fields: string | string[]) => plan(fields).openItems.filter((i) => i.kind === 'blocker_gap').length;
  assert.equal(blockers('sim_swap'), 1);
  assert.equal(blockers('reassigned_number'), 1);
  assert.equal(blockers(['caller_name', 'sim_swap']), 1);
  assert.equal(blockers('line_type_intelligence,caller_name'), 0);
  // A supported value's words don't prove a gap that happens to mention them.
  const vonage = buildPlan({ schema_version: 1, flows: [{ id: 'f1', flow: 'msg.outbound.sms', competitor: 'vonage', summary: 'x', locations: [{ path: 'a.js' }], parameters: { channel: 'sms' }, confidence: 'high' }] }, shipped);
  assert.equal(vonage.openItems.filter((i) => i.kind === 'blocker_gap').length, 0, 'channel: sms is no binary/flash SMS evidence');
});

test('a value qualification on one key does not restrict another key of the same entry (shipped knowledge)', async () => {
  const { defaultKnowledgeRoot, loadKnowledge } = await import('../src/knowledge.js');
  const shipped = loadKnowledge(defaultKnowledgeRoot());
  const rows = buildPlan(
    { schema_version: 1, flows: [{ id: 'f1', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], parameters: { SendAt: '2026-12-09T10:00:00Z', ScheduleType: 'fixed' }, confidence: 'high' }] },
    shipped,
  ).tasks.find((t) => t.flow.id === 'msg.outbound.sms')!.instances[0].parameters;
  for (const row of rows) assert.ok(row.telnyx !== undefined, `${row.name} is mapped`);
});

test('pipe-separated knowledge values are alternatives, and loose single values keep their mapping (shipped knowledge)', async () => {
  assert.deepEqual(parameterKeys('transferPlan.sipVerb = bye | dial')[0].values, ['bye', 'dial']);
  const { defaultKnowledgeRoot, loadKnowledge } = await import('../src/knowledge.js');
  const shipped = loadKnowledge(defaultKnowledgeRoot());
  for (const sipVerb of ['bye', 'dial', 'refer']) {
    const row = buildPlan(
      { schema_version: 1, flows: [{ id: 'f1', flow: 'voice.inbound.forward', competitor: 'vapi', summary: 'x', locations: [{ path: 'a.js' }], parameters: { 'transferPlan.sipVerb': sipVerb }, confidence: 'high' }] },
      shipped,
    ).tasks.find((t) => t.flow.id === 'voice.inbound.forward')!.instances[0].parameters[0];
    assert.notEqual(row.telnyx, undefined, `sipVerb ${sipVerb} stays mapped`);
  }
});

test('a qualified name after a value-qualified entry is a parameter, not a value', () => {
  const keys = parameterKeys('connect@eventType=synchronous / connect@eventUrl');
  assert.deepEqual(keys.map((k) => [k.full, k.values ?? null]), [['connecteventtype', ['synchronous']], ['connecteventurl', null]]);
  assert.deepEqual(parameterKeys('transferPlan.mode = warm-transfer-say-message | warm-transfer-say-summary')[0].values, ['warmtransfersaymessage', 'warmtransfersaysummary']);
});

test('a Vapi warm-transfer mode maps to its own entry (shipped knowledge)', async () => {
  const { defaultKnowledgeRoot, loadKnowledge } = await import('../src/knowledge.js');
  const shipped = loadKnowledge(defaultKnowledgeRoot());
  const row = (mode: string) => buildPlan(
    { schema_version: 1, flows: [{ id: 'f1', flow: 'voice.inbound.forward', competitor: 'vapi', summary: 'x', locations: [{ path: 'a.js' }], parameters: { 'transferPlan.mode': mode }, confidence: 'high' }] },
    shipped,
  ).tasks.find((t) => t.flow.id === 'voice.inbound.forward')!.instances[0].parameters[0];
  assert.ok(row('warm-transfer-say-summary').matchedValue, `matched ${row('warm-transfer-say-summary').telnyx}`);
  // "warm-transfer-wait-for-operator-to-speak-first-*" is a prefix; "(default)" is a note, not part of the value.
  const operator = row('warm-transfer-wait-for-operator-to-speak-first-and-then-say-message');
  assert.equal(operator.telnyx, 'transfer.warm_transfer_acceptance');
  assert.ok(operator.matchedValue);
  assert.equal(row('blind-transfer').telnyx, 'transfer (default behaviour)');
  assert.ok(row('blind-transfer').matchedValue);
  assert.deepEqual(parameterKeys('mode = a-* / b')[0].values, ['a*', 'b']);
  assert.equal(row('warm-transfer-wait').matchedValue, undefined, 'a shorter value is not covered by the prefix');
});

test('setting one element\'s attribute does not hide another element\'s known difference (shipped knowledge)', async () => {
  const { defaultKnowledgeRoot, loadKnowledge } = await import('../src/knowledge.js');
  const shipped = loadKnowledge(defaultKnowledgeRoot());
  const unset = (parameters: Record<string, string>) =>
    buildPlan({ schema_version: 1, flows: [{ id: 'f1', flow: 'voice.inbound.forward', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], constructs: ['<Dial>', '<Number>', '<Sip>'], parameters, confidence: 'high' }] }, shipped)
      .tasks.find((t) => t.flow.id === 'voice.inbound.forward')!.unsetDifferences.map((d) => d.competitor);
  const afterNumber = unset({ 'Number@statusCallbackEvent': 'completed' });
  assert.ok(afterNumber.includes('Sip@statusCallbackEvent'), 'the Sip default change is still flagged');
  assert.ok(!afterNumber.includes('Number@statusCallbackEvent'), 'the Number one is covered by the set parameter');
  assert.ok(!unset({ statusCallbackEvent: 'completed' }).includes('Sip@statusCallbackEvent'), 'a bare name may mean either, so it still covers both');
});

test('a named Twilio stream keeps the stop-by-name warning (shipped knowledge)', async () => {
  const { defaultKnowledgeRoot, loadKnowledge } = await import('../src/knowledge.js');
  const shipped = loadKnowledge(defaultKnowledgeRoot());
  for (const name of ['Stream@name', 'stream@name']) {
    const row = buildPlan(
      { schema_version: 1, flows: [{ id: 'f1', flow: 'voice.media_stream', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], constructs: ['<Start><Stream>'], parameters: { [name]: 'agent' }, confidence: 'high' }] },
      shipped,
    ).tasks.find((t) => t.flow.id === 'voice.media_stream')!.instances[0].parameters[0];
    assert.equal(row.telnyx, '<Stop><Stream/>', `${name} maps to the dedicated entry`);
    assert.match(row.difference ?? '', /no stop-by-name/);
  }
});

test('compound markup constructs count each tag (shipped knowledge)', async () => {
  assert.deepEqual([...constructOwners(['<Dial><Application>', '<Start><Stream name="x">', 'client.calls.create()'])], ['dial', 'application', 'start', 'stream', 'create']);
  const { defaultKnowledgeRoot, loadKnowledge } = await import('../src/knowledge.js');
  const shipped = loadKnowledge(defaultKnowledgeRoot());
  const blockers = (constructs: string[]) =>
    buildPlan({ schema_version: 1, flows: [{ id: 'f1', flow: 'voice.inbound.forward', competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], constructs, confidence: 'high' }] }, shipped)
      .openItems.filter((i) => i.kind === 'blocker_gap' && i.text.includes('<Dial><Application>')).length;
  assert.equal(blockers(['<Dial><Application>']), 1);
  assert.equal(blockers(['<Dial>', '<Application>']), 1);
  assert.equal(blockers(['<Dial><Number>']), 0);
});

test('a gap\'s explicit evidence proves it only for the listed value (shipped knowledge)', async () => {
  const { defaultKnowledgeRoot, loadKnowledge } = await import('../src/knowledge.js');
  const shipped = loadKnowledge(defaultKnowledgeRoot());
  const hipaa = (value: unknown) =>
    buildPlan({ schema_version: 1, flows: [{ id: 'f1', flow: 'voice.ai_agent', competitor: 'vapi', summary: 'x', locations: [{ path: 'a.js' }], parameters: { 'compliancePlan.hipaaEnabled': value as string }, confidence: 'high' }] }, shipped)
      .openItems.filter((i) => i.kind === 'blocker_gap' && i.text.includes('HIPAA')).length;
  assert.equal(hipaa(true), 1);
  assert.equal(hipaa('true'), 1);
  assert.equal(hipaa(false), 0);
});

test('a bare name prefers the entry of a construct the flow uses over an unrelated bare entry (shipped knowledge)', async () => {
  const { defaultKnowledgeRoot, loadKnowledge } = await import('../src/knowledge.js');
  const shipped = loadKnowledge(defaultKnowledgeRoot());
  const row = (flow: string, constructs: string[]) =>
    buildPlan({ schema_version: 1, flows: [{ id: 'f1', flow, competitor: 'twilio', summary: 'x', locations: [{ path: 'a.js' }], constructs, parameters: { trim: 'trim-silence' }, confidence: 'high' }] }, shipped)
      .tasks.find((t) => t.flow.id === flow)!.instances[0].parameters[0];
  const ivr = row('voice.inbound.ivr', ['<Gather>', '<Dial>']);
  assert.equal(ivr.telnyx, null);
  assert.match(ivr.difference ?? '', /not supported/);
  assert.equal(row('voice.outbound.call', ['client.calls.create']).telnyx, 'Trim', 'the REST entry still applies to REST calls');
});
