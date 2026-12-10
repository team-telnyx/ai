import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { main } from '../src/cli.js';
import { importTwilioUsage, parseUsageRecords } from '../src/usage-import.js';
import { FIXTURE_KNOWLEDGE } from './helpers.js';

const CSV = [
  'Category,Description,Start Date,End Date,Count,Count Unit,Usage,Usage Unit,Price,Price Unit',
  'calls,Voice Minutes,2026-11-01,2026-11-30,"1,200",calls,"9,000",minutes,100.00,usd',
  'calls-outbound,Outbound Voice Minutes,2026-11-01,2026-11-30,700,calls,"4,000",minutes,60.00,usd',
  'calls-inbound-local,Inbound Local,2026-11-01,2026-11-30,500,calls,5000,minutes,40.00,usd',
  'sms-outbound,"Outbound SMS, long code",2026-11-01,2026-11-30,2500,messages,3100,messages,25.00,usd',
  'phonenumbers-local,Local Numbers,2026-11-01,2026-11-30,12,numbers,12,numbers,13.80,usd',
  'totalprice,Total Price,2026-11-01,2026-11-30,,,240.00,usd,240.00,usd',
  'conversations-api-requests,API requests,2026-11-01,2026-11-30,10,requests,10,requests,0,usd',
].join('\n');

test('a Twilio CSV export becomes monthly quantities without double counting rollups', () => {
  const result = importTwilioUsage(parseUsageRecords(CSV));
  assert.deepEqual(result.quantities, {
    voice_outbound_local_per_min: 4000,
    voice_inbound_local_per_min: 5000,
    sms_outbound_per_segment: 3100,
    number_local_per_month: 12,
  });
  assert.equal(result.days, 30);
  assert.equal(result.scale, 1);
  const skipped = Object.fromEntries(result.skipped.map((s) => [s.category, s.reason]));
  assert.match(skipped.calls, /total of other categories/);
  assert.match(skipped.totalprice, /total of other categories/);
  assert.match(skipped['conversations-api-requests'], /no matching rate/);
});

test('API JSON with a quarter of daily records is summed and scaled to one month; numbers held are averaged', () => {
  const records = [];
  for (let day = 0; day < 91; day += 1) {
    const date = new Date(Date.UTC(2026, 6, 1 + day)).toISOString().slice(0, 10);
    records.push({ category: 'sms-inbound', count: '10', usage: '10', start_date: date, end_date: date });
  }
  records.push(
    { category: 'phonenumbers-local', count: '5', usage: '5', start_date: '2026-07-01', end_date: '2026-07-31' },
    { category: 'phonenumbers-local', count: '5', usage: '5', start_date: '2026-08-01', end_date: '2026-08-31' },
    { category: 'phonenumbers-local', count: '5', usage: '5', start_date: '2026-09-01', end_date: '2026-09-30' },
  );
  const result = importTwilioUsage(parseUsageRecords(JSON.stringify({ usage_records: records })));
  assert.equal(result.days, 92);
  assert.equal(result.quantities.sms_inbound_per_segment, Math.round(910 * (30.4375 / 92) * 100) / 100);
  assert.equal(result.quantities.number_local_per_month, 5);
});

test('numbers held are averaged per record, whether records are daily, monthly or one long period', () => {
  const daily = [];
  for (let day = 0; day < 30; day += 1) {
    const date = new Date(Date.UTC(2026, 10, 1 + day)).toISOString().slice(0, 10);
    daily.push({ category: 'phonenumbers-local', count: '5', usage: '5', start_date: date, end_date: date });
  }
  assert.equal(importTwilioUsage(parseUsageRecords(JSON.stringify({ usage_records: daily }))).quantities.number_local_per_month, 5);
  const quarter = [{ category: 'phonenumbers-tollfree', count: '6', usage: '6', start_date: '2026-07-01', end_date: '2026-09-30' }];
  assert.equal(importTwilioUsage(parseUsageRecords(JSON.stringify({ usage_records: quarter }))).quantities.number_tollfree_per_month, 2);
});

test('telnyx-migrate usage writes usage.json, keeps other providers and rejects unknown sources', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'telnyx-migrate-usage-'));
  const exportPath = join(dir, 'twilio-usage.csv');
  writeFileSync(exportPath, CSV);
  writeFileSync(join(dir, 'usage.json'), JSON.stringify({ vapi: { ai_agent_per_min: 1000 }, twilio: { lookup_line_type_per_request: 200, sms_outbound_per_segment: 1 } }));
  const out: string[] = [];
  const err: string[] = [];
  const io = { out: (t: string) => out.push(t), err: (t: string) => err.push(t) };
  assert.equal(await main(['usage', '--from', 'twilio', exportPath, '--out', dir, '--knowledge', FIXTURE_KNOWLEDGE], io), 0, err.join('\n'));
  const usage = JSON.parse(readFileSync(join(dir, 'usage.json'), 'utf8'));
  assert.equal(usage.twilio.sms_outbound_per_segment, 3100);
  assert.equal(usage.vapi.ai_agent_per_min, 1000);
  assert.equal(usage.twilio.lookup_line_type_per_request, 200, 'hand-entered quantities the export lacks are kept');
  assert.ok(out[0].startsWith('Imported 4 usage categories'));

  // A usage file wrapped in { "usage": { ... } } gets the import inside the envelope, where the report reads it.
  const wrapped = mkdtempSync(join(tmpdir(), 'telnyx-migrate-usage-'));
  writeFileSync(join(wrapped, 'usage.json'), JSON.stringify({ usage: { twilio: { sms_outbound_per_segment: 10, lookup_line_type_per_request: 7 }, vapi: { ai_agent_per_min: 5 } } }));
  assert.equal(await main(['usage', '--from', 'twilio', exportPath, '--out', wrapped, '--knowledge', FIXTURE_KNOWLEDGE], io), 0, err.join('\n'));
  const rewrapped = JSON.parse(readFileSync(join(wrapped, 'usage.json'), 'utf8'));
  assert.equal(rewrapped.usage.twilio.sms_outbound_per_segment, 3100);
  assert.equal(rewrapped.usage.vapi.ai_agent_per_min, 5);
  assert.equal(rewrapped.usage.twilio.lookup_line_type_per_request, 7);
  assert.equal(rewrapped.twilio, undefined);

  assert.equal(await main(['usage', '--from', 'acme', exportPath, '--out', dir], io), 1);
});
