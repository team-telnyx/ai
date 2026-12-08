import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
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

test('scan then plan produces all output files', async () => {
  const root = prepareApp('twilio-node');
  const scanRun = capture();
  assert.equal(await main(['scan', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], scanRun.io), 0);
  const outDir = join(root, 'telnyx-migration');
  assert.ok(existsSync(join(outDir, 'inventory.json')));
  const classify = readFileSync(join(outDir, 'CLASSIFY_PROMPT.md'), 'utf8');
  assert.ok(classify.includes('`src/server.js`'));
  assert.ok(classify.includes('Twilio constructs: `<Gather>`'));
  assert.ok(scanRun.out[0].startsWith('Found Twilio (3 files)'));

  writeFileSync(
    join(outDir, 'flows.json'),
    JSON.stringify({
      schema_version: 1,
      flows: [
        {
          id: 'f1',
          flow: 'voice.inbound.ivr',
          competitor: 'twilio',
          summary: 'Speech and DTMF menu.',
          locations: [{ path: 'src/server.js', start_line: 7, end_line: 12 }],
          parameters: { speechTimeout: 'auto' },
          confidence: 'high',
        },
      ],
    }),
  );
  const planRun = capture();
  assert.equal(await main(['plan', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], planRun.io), 0, planRun.err.join('\n'));
  for (const name of ['MIGRATION_GUIDE.md', 'MIGRATION_REPORT.html', 'AGENT_PROMPT.md', 'SETUP.md']) {
    assert.ok(existsSync(join(outDir, name)), `${name} missing`);
  }
  const prompt = readFileSync(join(outDir, 'AGENT_PROMPT.md'), 'utf8');
  assert.ok(prompt.includes('```javascript'), 'the scan found JavaScript, so its snippet is used');
  assert.ok(!prompt.includes('```python'));

  const rescan = capture();
  assert.equal(await main(['scan', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], rescan.io), 0);
  const inventory = JSON.parse(readFileSync(join(outDir, 'inventory.json'), 'utf8'));
  assert.ok(!inventory.files.some((f: { path: string }) => f.path.startsWith('telnyx-migration/')), 'output folder is not rescanned');
});

test('plan explains missing or invalid flows files', async () => {
  const root = prepareApp('twilio-node');
  const missing = capture();
  assert.equal(await main(['plan', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], missing.io), 1);
  assert.ok(missing.err[0].includes('No flows file'));
  const steps = missing.err.join('\n');
  assert.match(steps, /Run `[^`]* scan` to write CLASSIFY_PROMPT\.md/, 'points at scan when it has not run');
  assert.match(steps, /Ask your coding agent: "Follow [^"]*CLASSIFY_PROMPT\.md"\. It writes [^\n]*flows\.json/);
  assert.match(steps, /Run `[^`]* plan` to write MIGRATION_REPORT\.html/);
  assert.equal(await main(['scan', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], capture().io), 0);
  const report = capture();
  assert.equal(await main(['report', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], report.io), 1);
  assert.match(report.err.join('\n'), /1\. Done: `[^`]* scan` wrote/, 'report gives the same pointer once scan has run');

  const flowsPath = join(root, 'flows.json');
  writeFileSync(flowsPath, JSON.stringify({ schema_version: 1, flows: [{ id: 'x', flow: 'nope' }] }));
  const invalid = capture();
  assert.equal(await main(['plan', '--root', root, '--flows', flowsPath, '--knowledge', FIXTURE_KNOWLEDGE], invalid.io), 1);
  assert.ok(invalid.err.some((line) => line.includes('"nope" is not a known flow type')));
});

test('help, version, unknown commands and knowledge validation', async () => {
  const help = capture();
  assert.equal(await main(['--help'], help.io), 0);
  assert.ok(help.out[0].includes('telnyx-migrate scan'));

  const none = capture();
  assert.equal(await main([], none.io), 1);

  const version = capture();
  assert.equal(await main(['--version'], version.io), 0);
  assert.match(version.out[0], /^\d+\.\d+\.\d+$/);

  const unknown = capture();
  assert.equal(await main(['migrate-everything'], unknown.io), 1);
  assert.ok(unknown.err[0].includes('Unknown command'));

  const valid = capture();
  assert.equal(await main(['validate-knowledge', '--knowledge', FIXTURE_KNOWLEDGE], valid.io), 0);
  assert.ok(valid.out[0].startsWith('Knowledge base OK: 6 flow types, 1 competitors, 2 Telnyx targets, 2 price lists.'));
});

test('interactive terminals get the branded output; NO_COLOR, --no-color and pipes stay plain', async () => {
  const ESC = '\u001b[';
  const root = prepareApp('twilio-node');
  const tty = () => {
    const run = capture();
    return { ...run, io: { ...run.io, tty: { out: true, err: false } } };
  };

  const rich = tty();
  assert.equal(await main(['scan', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], rich.io, { env: {} }), 0);
  const richText = rich.out.join('\n');
  assert.ok(richText.includes(ESC), 'colour codes on a terminal');
  assert.ok(richText.includes('Providers found'));
  assert.ok(richText.includes('█'), 'banner');

  for (const [args, env] of [[['--no-color'], {}], [[], { NO_COLOR: '1' }], [[], { TERM: 'dumb' }]] as const) {
    const plain = tty();
    assert.equal(await main(['scan', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE, ...args], plain.io, { env }), 0);
    assert.ok(!plain.out.join('\n').includes(ESC), `no colour with ${JSON.stringify({ args, env })}`);
    assert.ok(plain.out[0].startsWith('Found Twilio'));
  }

  const piped = capture();
  assert.equal(await main(['scan', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], piped.io, { env: {} }), 0);
  assert.ok(!piped.out.join('\n').includes(ESC), 'no colour when not a terminal');

  const forced = capture();
  assert.equal(await main(['--help'], forced.io, { env: { FORCE_COLOR: '1' } }), 0);
  assert.ok(forced.out.join('\n').includes(ESC), 'FORCE_COLOR turns colour on');
});

test('prompts tell the agent the command that actually runs this CLI', async () => {
  const { selfCommand } = await import('../src/cli.js');
  assert.equal(selfCommand({}, '/home/dev/.npm/_npx/abc/node_modules/@telnyx/migrate/bin/telnyx-migrate.mjs'), 'npx @telnyx/migrate');
  assert.equal(selfCommand({ PATH: '' }, '/work/ai/migration/bin/telnyx-migrate.mjs'), 'node /work/ai/migration/bin/telnyx-migrate.mjs');
  const binDir = mkdtempSync(join(tmpdir(), 'telnyx-migrate-bin-'));
  const script = join(binDir, 'real.mjs');
  writeFileSync(script, '');
  symlinkSync(script, join(binDir, 'telnyx-migrate'));
  assert.equal(selfCommand({ PATH: binDir }, script), 'telnyx-migrate');
});

test('paths in printed commands are quoted, and the classify prompt uses paths relative to the repository root', async () => {
  const { shellQuote } = await import('../src/cli.js');
  assert.equal(shellQuote('/work/ai/migration/bin/telnyx-migrate.mjs'), '/work/ai/migration/bin/telnyx-migrate.mjs');
  assert.equal(shellQuote('/home/dev/My Code/bin.mjs'), "'/home/dev/My Code/bin.mjs'");
  assert.equal(shellQuote("it's"), "'it'\\''s'");

  const root = prepareApp('twilio-node');
  const run = capture();
  const out = join(root, 'plans', 'v1');
  assert.equal(await main(['scan', '--root', root, '--out', out, '--knowledge', FIXTURE_KNOWLEDGE], run.io), 0);
  const prompt = readFileSync(join(out, 'CLASSIFY_PROMPT.md'), 'utf8');
  assert.match(prompt, /write `plans\/v1\/flows\.json` and run `[^`]* plan --out plans\/v1` from the repository root/);
});

test('the terminal cost summary says so when Telnyx costs more at list prices', async () => {
  const root = prepareApp('twilio-node');
  const scanRun = capture();
  assert.equal(await main(['scan', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], scanRun.io), 0);
  writeFileSync(join(root, 'telnyx-migration', 'flows.json'), JSON.stringify({ schema_version: 1, flows: [{ id: 'f1', flow: 'msg.outbound.sms', competitor: 'twilio', summary: 'alerts', locations: [{ path: 'src/server.js' }], confidence: 'high' }] }));
  const rich = capture();
  const io = { ...rich.io, tty: { out: true, err: false } };
  writeFileSync(join(root, 'telnyx-migration', 'usage.json'), JSON.stringify({ twilio: { sms_outbound_per_segment: 1000 } }));
  assert.equal(await main(['plan', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], io, { env: {} }), 0);
  const text = rich.out.join('\n').replace(/\u001b\[[0-9;]*m/g, '');
  assert.ok(/Saving|Difference/.test(text), text);
  assert.ok(!/Saving\s+-\$/.test(text), 'never a negative "Saving"');
});

test('scan never reads a previous telnyx-migration folder, even with --out elsewhere', async () => {
  const root = prepareApp('twilio-node');
  const first = capture();
  assert.equal(await main(['scan', '--root', root, '--knowledge', FIXTURE_KNOWLEDGE], first.io), 0);
  const elsewhere = mkdtempSync(join(tmpdir(), 'telnyx-migrate-out-'));
  const second = capture();
  assert.equal(await main(['scan', '--root', root, '--out', elsewhere, '--knowledge', FIXTURE_KNOWLEDGE], second.io), 0);
  const inventory = JSON.parse(readFileSync(join(elsewhere, 'inventory.json'), 'utf8'));
  assert.ok(!inventory.files.some((f: { path: string }) => f.path.startsWith('telnyx-migration/')));
});
