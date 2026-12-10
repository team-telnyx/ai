import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { main } from '../src/cli.js';
import { exportTwilio, redactSecrets } from '../src/export.js';
import type { Fetch } from '../src/report/ai.js';
import { FIXTURE_KNOWLEDGE, prepareApp } from './helpers.js';

const json = (data: unknown, status = 200) => ({ ok: status < 300, status, text: async () => JSON.stringify(data) });

/** A stand-in for Twilio's APIs: two pages of numbers, one TwiML App, one Studio flow with a secret in it. */
function fakeTwilio(calls: string[]): Fetch {
  return async (url, init) => {
    calls.push(`${init.method} ${url} ${init.headers.Authorization?.slice(0, 5)}`);
    const u = new URL(url);
    if (u.pathname.endsWith('/IncomingPhoneNumbers.json') && !u.searchParams.get('Page')) {
      return json({ incoming_phone_numbers: [{ phone_number: '+15550001111', voice_url: 'https://app.example/voice', auth_token: 'leak?' }], next_page_uri: `${u.pathname}?PageSize=1000&Page=1` });
    }
    if (u.pathname.endsWith('/IncomingPhoneNumbers.json')) return json({ incoming_phone_numbers: [{ phone_number: '+15550002222', sms_url: 'https://app.example/sms' }], next_page_uri: null });
    if (u.pathname.endsWith('/Applications.json')) return json({ applications: [{ sid: 'AP1', friendly_name: 'Client app', voice_url: 'https://app.example/client' }], next_page_uri: null });
    if (u.hostname === 'messaging.twilio.com') return json({ message: 'Forbidden' }, 403);
    if (u.hostname === 'studio.twilio.com' && u.pathname === '/v2/Flows') return json({ flows: [{ sid: 'FW1', friendly_name: 'IVR' }], meta: { next_page_url: null } });
    if (u.hostname === 'studio.twilio.com') return json({ sid: 'FW1', friendly_name: 'IVR', status: 'published', definition: { states: [{ name: 'Trigger', type: 'trigger' }, { name: 'http', type: 'make-http-request', properties: { url: 'https://crm', api_key: 'sk_live_123' } }] } });
    return json({ message: 'not found' }, 404);
  };
}

test('Twilio export follows pagination, keeps going past a forbidden API, and needs credentials', async () => {
  const calls: string[] = [];
  const result = await exportTwilio({ TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'secret' }, fakeTwilio(calls));
  assert.deepEqual(result.summary, ['Phone numbers: 2', 'TwiML Apps: 1', 'Studio flows: 1']);
  assert.match(result.warnings[0], /Messaging Services not exported: .*HTTP 403/);
  assert.deepEqual(result.files.map((f) => f.name), ['phone-numbers.json', 'twiml-apps.json', 'studio-flows/FW1.json']);
  assert.ok(calls.every((c) => c.startsWith('GET ') && c.endsWith('Basic')), 'read-only requests with basic auth');
  // Only known configuration fields are kept from number records.
  assert.equal(JSON.stringify(result.files[0].data).includes('leak?'), false);
  await assert.rejects(exportTwilio({}, fakeTwilio([])), /TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN/);
});

test('secrets inside exported configuration are redacted', () => {
  assert.deepEqual(redactSecrets({ url: 'https://crm', api_key: 'sk', nested: [{ Authorization: 'Bearer x', name: 'n' }], token: '' }), {
    url: 'https://crm', api_key: '[redacted]', nested: [{ Authorization: '[redacted]', name: 'n' }], token: '',
  });
});

test('telnyx-migrate export writes redacted files and scan lists them in the classify prompt', async () => {
  const root = prepareApp('twilio-node');
  const out: string[] = [];
  const err: string[] = [];
  const io = { out: (t: string) => out.push(t), err: (t: string) => err.push(t) };
  const deps = { env: { TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'secret' }, fetch: fakeTwilio([]) };
  // A flow from an earlier export that has since been deleted in Twilio.
  const stalePath = join(root, 'telnyx-migration', 'provider-config', 'twilio', 'studio-flows', 'FW_DELETED.json');
  mkdirSync(join(stalePath, '..'), { recursive: true });
  writeFileSync(stalePath, '{}');
  assert.equal(await main(['export', '--from', 'twilio', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], io, deps), 0, err.join('\n'));
  const flowPath = join(root, 'telnyx-migration', 'provider-config', 'twilio', 'studio-flows', 'FW1.json');
  assert.ok(existsSync(flowPath));
  assert.ok(!existsSync(stalePath), 'a refresh drops files for resources that no longer exist');
  const flow = readFileSync(flowPath, 'utf8');
  assert.ok(flow.includes('[redacted]') && !flow.includes('sk_live_123'));
  assert.ok(!readFileSync(join(root, 'telnyx-migration', 'provider-config', 'twilio', 'phone-numbers.json'), 'utf8').includes('secret'));
  assert.ok(out.some((l) => l.includes('Exported 3 file(s)')));

  assert.equal(await main(['scan', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], io, { env: {} }), 0);
  const prompt = readFileSync(join(root, 'telnyx-migration', 'CLASSIFY_PROMPT.md'), 'utf8');
  assert.match(prompt, /## Exported dashboard configuration[\s\S]*`telnyx-migration\/provider-config\/twilio\/studio-flows\/FW1\.json`/);

  assert.equal(await main(['export', '--from', 'acme'], io), 1);
});

test('Vapi and ElevenLabs exports read assistants, tools and agents with the right auth headers', async () => {
  const { exportVapi, exportElevenLabs } = await import('../src/export.js');
  const seen: string[] = [];
  const vapi: Fetch = async (url, init) => {
    seen.push(`${new URL(url).pathname} ${init.headers.Authorization}`);
    if (url.includes('/assistant')) return json([{ id: 'a1', name: 'Dental', model: { provider: 'openai' } }]);
    if (url.includes('/tool')) return json([{ id: 't1', type: 'function' }]);
    if (url.includes('/phone-number')) return json([]);
    return json({ message: 'nope' }, 404);
  };
  const v = await exportVapi({ VAPI_API_KEY: 'k' }, vapi);
  assert.deepEqual(v.files.map((f) => f.name), ['assistants/a1.json', 'tools/t1.json']);
  assert.deepEqual(v.summary, ['Assistants: 1', 'Tools: 1', 'Phone numbers: 0']);
  assert.equal(v.warnings.length, 1, 'squads 404 is a warning, not a failure');
  assert.ok(seen.every((s) => s.endsWith('Bearer k')));

  const eleven: Fetch = async (url, init) => {
    assert.equal(init.headers['xi-api-key'], 'x');
    const u = new URL(url);
    if (u.pathname === '/v1/convai/agents' && !u.searchParams.get('cursor')) return json({ agents: [{ agent_id: 'ag1' }], has_more: true, next_cursor: 'c2' });
    if (u.pathname === '/v1/convai/agents') return json({ agents: [{ agent_id: 'ag2' }], has_more: false });
    if (u.pathname.startsWith('/v1/convai/agents/')) return json({ agent_id: u.pathname.split('/').pop(), conversation_config: {} });
    if (u.pathname === '/v1/convai/tools') return json({ tools: [{ id: 'tool1', tool_config: { type: 'webhook', api_schema: { url: 'https://crm.example/lookup', method: 'POST' } } }], has_more: false, next_cursor: null });
    if (u.pathname === '/v1/convai/phone-numbers') return json([{ phone_number: '+15550001111' }]);
    return json({}, 404);
  };
  const e = await exportElevenLabs({ ELEVENLABS_API_KEY: 'x' }, eleven);
  assert.deepEqual(e.files.map((f) => f.name), ['agents/ag1.json', 'agents/ag2.json', 'tools/tool1.json', 'phone-numbers.json']);
  assert.ok(e.summary.includes('Tools: 1'));
  await assert.rejects(exportElevenLabs({}, eleven), /ELEVENLABS_API_KEY/);
});

test('an export where every request fails keeps the earlier snapshot and exits non-zero', async () => {
  const root = prepareApp('twilio-node');
  const kept = join(root, 'telnyx-migration', 'provider-config', 'vapi', 'assistants', 'a1.json');
  mkdirSync(join(kept, '..'), { recursive: true });
  writeFileSync(kept, '{}');
  const err: string[] = [];
  const io = { out: () => {}, err: (t: string) => err.push(t) };
  const unauthorized: Fetch = async () => json({ message: 'Invalid key' }, 401);
  assert.equal(await main(['export', '--from', 'vapi', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], io, { env: { VAPI_API_KEY: 'expired' }, fetch: unauthorized }), 1);
  assert.ok(existsSync(kept), 'the earlier export is not deleted');
  assert.match(err.join('\n'), /Nothing exported from vapi; the earlier export is kept/);
});

test('redaction covers header pairs and credentials in URLs', () => {
  const widget = {
    url: 'https://admin:hunter2@crm.example/hook?api_key=abc123&order=7',
    headers: [{ key: 'Authorization', value: 'Bearer xyz' }, { key: 'Accept', value: 'application/json' }],
  };
  const out = JSON.stringify(redactSecrets(widget));
  for (const leaked of ['hunter2', 'admin', 'abc123', 'Bearer xyz']) assert.ok(!out.includes(leaked), `${leaked} is redacted`);
  assert.ok(out.includes('order=7') && out.includes('application/json'), 'non-secret values are kept');
});

test('export and usage keep provider-config and usage.json out of git', async () => {
  const root = prepareApp('twilio-node');
  const io = { out: () => {}, err: () => {} };
  assert.equal(await main(['export', '--from', 'twilio', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], io, { env: { TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'secret' }, fetch: fakeTwilio([]) }), 0);
  const ignore = readFileSync(join(root, 'telnyx-migration', '.gitignore'), 'utf8');
  assert.match(ignore, /^provider-config\/$/m);
  assert.match(ignore, /^usage\.json$/m);

  // An earlier setup --apply already wrote a .gitignore: export still adds its entries and keeps setup's.
  const after = prepareApp('twilio-node');
  mkdirSync(join(after, 'telnyx-migration'), { recursive: true });
  writeFileSync(join(after, 'telnyx-migration', '.gitignore'), 'telnyx.env\n');
  assert.equal(await main(['export', '--from', 'twilio', '--root', after, '--knowledge', FIXTURE_KNOWLEDGE], io, { env: { TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'secret' }, fetch: fakeTwilio([]) }), 0);
  const merged = readFileSync(join(after, 'telnyx-migration', '.gitignore'), 'utf8');
  assert.match(merged, /^telnyx\.env$/m);
  assert.match(merged, /^provider-config\/$/m);
  assert.match(merged, /^usage\.json$/m);
});

test('a refresh keeps the earlier export of a resource type whose request failed', async () => {
  const root = prepareApp('twilio-node');
  const base = join(root, 'telnyx-migration', 'provider-config', 'twilio');
  const io = { out: () => {}, err: () => {} };
  const env = { TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'secret' };
  assert.equal(await main(['export', '--from', 'twilio', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], io, { env, fetch: fakeTwilio([]) }), 0);
  assert.ok(existsSync(join(base, 'studio-flows', 'FW1.json')));
  const studioDown = fakeTwilio([]);
  const failing: Fetch = async (url, init) => (new URL(url).hostname === 'studio.twilio.com' ? json({ message: 'Service unavailable' }, 503) : studioDown(url, init));
  assert.equal(await main(['export', '--from', 'twilio', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], io, { env, fetch: failing }), 0);
  assert.ok(existsSync(join(base, 'studio-flows', 'FW1.json')), 'Studio flows from the earlier export are kept');
  assert.ok(existsSync(join(base, 'phone-numbers.json')));
});

test('a list longer than the export reads is a failure, not a silent partial export', async () => {
  const studioEndless: Fetch = async (url, init) => {
    const u = new URL(url);
    if (u.hostname === 'studio.twilio.com' && u.pathname === '/v2/Flows') {
      const page = Number(u.searchParams.get('Page') ?? 0);
      return json({ flows: Array.from({ length: 50 }, (_, i) => ({ sid: `FW${page}_${i}` })), meta: { next_page_url: `https://studio.twilio.com/v2/Flows?PageSize=50&Page=${page + 1}` } });
    }
    if (u.hostname === 'studio.twilio.com') return json({ sid: u.pathname.split('/').pop(), definition: {} });
    return fakeTwilio([])(url, init);
  };
  const result = await exportTwilio({ TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'secret' }, studioEndless);
  assert.ok(result.failed.includes('studio-flows'));
  assert.ok(!result.files.some((f) => f.name.startsWith('studio-flows/')));
  assert.match(result.warnings.join('\n'), /Studio flows not exported: more than 2000 flows/);
});
