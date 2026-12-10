import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { main } from '../src/cli.js';
import { FIXTURE_KNOWLEDGE, prepareApp } from './helpers.js';

function capture() {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (t: string) => out.push(t), err: (t: string) => err.push(t) }, out, err };
}

/** A stand-in `telnyx` binary: logs each call and prints an id for creates. FAIL_ON makes one resource fail. */
function fakeTelnyx(): { bin: string; log: string } {
  const bin = mkdtempSync(join(tmpdir(), 'fake-telnyx-'));
  const log = join(bin, 'calls.log');
  writeFileSync(
    join(bin, 'telnyx'),
    [
      '#!/usr/bin/env bash',
      'echo "$*" >> "$TELNYX_LOG"',
      'if [ "$1" = "--version" ]; then echo "telnyx 0.32.0"; exit 0; fi',
      'if [ -n "${FAIL_ON:-}" ] && [ "$1" = "$FAIL_ON" ]; then echo "422 invalid webhook" >&2; exit 1; fi',
      'case "$2" in create) echo "$1-id" ;; retrieve) echo "gencred1" ;; *) echo ok ;; esac',
      '',
    ].join('\n'),
    { mode: 0o755 },
  );
  return { bin, log };
}

function plannedApp(): { root: string; outDir: string } {
  const root = prepareApp('twilio-node');
  const outDir = join(root, 'telnyx-migration');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    join(outDir, 'flows.json'),
    JSON.stringify({
      schema_version: 1,
      flows: [{ id: 'f1', flow: 'voice.inbound.ivr', competitor: 'twilio', summary: 'IVR', locations: [{ path: 'src/server.js' }], confidence: 'high' }],
    }),
  );
  return { root, outDir };
}

const URLS = { VOICE_URL: 'https://app.example.org/voice', VOICE_STATUS_URL: 'https://app.example.org/status' };

test('setup lists what it would create, and asks for the webhook URLs first', async () => {
  const { root, outDir } = plannedApp();
  const { bin, log } = fakeTelnyx();
  const env = { PATH: `${bin}:/usr/bin:/bin`, TELNYX_LOG: log, TELNYX_API_KEY: 'KEY' };

  const missing = capture();
  assert.equal(await main(['setup', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], missing.io, { env }), 1);
  assert.match(missing.err.join('\n'), /Set VOICE_URL, VOICE_STATUS_URL/);

  const preview = capture();
  assert.equal(await main(['setup', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], preview.io, { env: { ...env, ...URLS } }), 0, preview.err.join('\n'));
  const text = preview.out.join('\n');
  assert.match(text, /Would create/);
  assert.match(text, /Outbound Voice Profile/);
  assert.match(text, /TeXML application/);
  assert.match(text, /Nothing was created/);
  assert.ok(!existsSync(log), 'a preview never calls the telnyx CLI');
  assert.ok(!existsSync(join(outDir, 'telnyx.env')));
});

test('setup --apply creates the resources with the telnyx CLI and writes telnyx.env and an undo script', async () => {
  const { root, outDir } = plannedApp();
  const { bin, log } = fakeTelnyx();
  const env = { PATH: `${bin}:/usr/bin:/bin`, TELNYX_LOG: log, TELNYX_API_KEY: 'KEY', PREFIX: 'acme', ...URLS };
  const run = capture();
  assert.equal(await main(['setup', '--apply', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], run.io, { env }), 0, run.err.join('\n'));

  const calls = readFileSync(log, 'utf8');
  assert.match(calls, /outbound-voice-profiles create --name acme-outbound --whitelisted-destination US/);
  assert.match(calls, /texml-applications create --friendly-name acme-texml --voice-url https:\/\/app\.example\.org\/voice/);
  assert.match(calls, /--outbound \{outbound_voice_profile_id: outbound-voice-profiles-id\}/);
  assert.ok(!/number-orders|porting/.test(calls), 'never buys or ports numbers');

  const dotenv = readFileSync(join(outDir, 'telnyx.env'), 'utf8');
  assert.match(dotenv, /^TELNYX_OUTBOUND_VOICE_PROFILE_ID=outbound-voice-profiles-id$/m);
  assert.match(dotenv, /^TELNYX_TEXML_APP_ID=texml-applications-id$/m);
  assert.match(dotenv, /^TELNYX_CONNECTION_ID=texml-applications-id$/m);
  assert.equal(statSync(join(outDir, 'telnyx.env')).mode & 0o077, 0, 'telnyx.env is private to the user');
  assert.match(readFileSync(join(outDir, '.gitignore'), 'utf8'), /^telnyx\.env$/m);

  const undo = readFileSync(join(outDir, 'telnyx-undo.sh'), 'utf8');
  assert.ok(undo.indexOf('texml-applications delete --id "texml-applications-id"') < undo.indexOf('outbound-voice-profiles delete --id "outbound-voice-profiles-id"'), 'newest first');
});

test('setup --apply reports what a failed run already created, with a script to delete it', async () => {
  const { root, outDir } = plannedApp();
  const { bin, log } = fakeTelnyx();
  const env = { PATH: `${bin}:/usr/bin:/bin`, TELNYX_LOG: log, TELNYX_API_KEY: 'KEY', FAIL_ON: 'texml-applications', ...URLS };
  const run = capture();
  assert.equal(await main(['setup', '--apply', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], run.io, { env }), 1);
  const errors = run.err.join('\n');
  assert.match(errors, /422 invalid webhook/);
  assert.match(errors, /Created before the failure, and not deleted: 1 resource/);
  assert.match(readFileSync(join(outDir, 'telnyx-undo.sh'), 'utf8'), /outbound-voice-profiles delete --id "outbound-voice-profiles-id"/);
  assert.ok(!existsSync(join(outDir, 'telnyx.env')));

  // A retry must not create a second set and overwrite the first run's undo script.
  const callsBefore = readFileSync(log, 'utf8');
  const retry = capture();
  assert.equal(await main(['setup', '--apply', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], retry.io, { env: { ...env, FAIL_ON: '' } }), 1);
  assert.match(retry.err.join('\n'), /already exist from an earlier run\. Nothing was created[\s\S]*telnyx-undo\.sh/);
  assert.equal(readFileSync(log, 'utf8'), callsBefore, 'no telnyx calls on a refused retry');
  assert.match(readFileSync(join(outDir, 'telnyx-undo.sh'), 'utf8'), /outbound-voice-profiles-id/);
});

test('setup --apply creates a new --out folder before creating anything, so the IDs are always saved', async () => {
  const { root, outDir } = plannedApp();
  const { bin, log } = fakeTelnyx();
  const freshOut = join(mkdtempSync(join(tmpdir(), 'setup-out-')), 'nested', 'out');
  const env = { PATH: `${bin}:/usr/bin:/bin`, TELNYX_LOG: log, TELNYX_API_KEY: 'KEY', ...URLS };
  const run = capture();
  const args = ['setup', '--apply', '--root', root, '--flows', join(outDir, 'flows.json'), '--out', freshOut, '--knowledge', FIXTURE_KNOWLEDGE];
  assert.equal(await main(args, run.io, { env }), 0, run.err.join('\n'));
  assert.match(readFileSync(join(freshOut, 'telnyx.env'), 'utf8'), /TELNYX_TEXML_APP_ID=texml-applications-id/);
  assert.ok(existsSync(join(freshOut, 'telnyx-undo.sh')));
});

test('the apply script records each undo right after its create, before any follow-up call', async () => {
  const { setupScript } = await import('../src/render/setup.js');
  const script = setupScript(['ovp', 'credential_connection', 'telephony_credential'], 'apply');
  const undo = script.findIndex((l) => l.startsWith('echo "UNDO:telnyx telephony-credentials delete'));
  const retrieve = script.findIndex((l) => l.includes('telephony-credentials retrieve'));
  assert.ok(undo > 0 && undo < retrieve, 'a failing retrieve still leaves the credential in the undo script');
});

test('setup --apply stops before creating anything without the telnyx CLI or an API key', async () => {
  const { root } = plannedApp();
  const noCli = capture();
  assert.equal(await main(['setup', '--apply', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], noCli.io, { env: { PATH: '/nonexistent', TELNYX_API_KEY: 'KEY', ...URLS } }), 1);
  assert.match(noCli.err.join('\n'), /telnyx` CLI was not found[\s\S]*Nothing was created/);
  const noKey = capture();
  assert.equal(await main(['setup', '--apply', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], noKey.io, { env: { PATH: '/usr/bin:/bin', ...URLS } }), 1);
  assert.match(noKey.err.join('\n'), /Set TELNYX_API_KEY first/);
});
