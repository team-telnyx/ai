import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { scan } from '../src/scan.js';
import { fixtureKnowledge, prepareApp } from './helpers.js';

const knowledge = fixtureKnowledge();

test('scan finds packages, imports, env vars, markup and webhook headers', () => {
  const root = prepareApp('twilio-node');
  const inventory = scan({ root, knowledge, toolVersion: '1.2.3' });

  assert.equal(inventory.tool.version, '1.2.3');
  assert.equal(inventory.providers.length, 1);
  const twilio = inventory.providers[0];
  assert.equal(twilio.competitor, 'twilio');
  assert.deepEqual(twilio.packages, [{ ecosystem: 'npm', name: 'twilio', version: '^5.3.0', manifest: 'package.json' }]);
  assert.deepEqual(twilio.env_vars, ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_NUMBER']);
  assert.equal(twilio.console_config[0].name, 'Studio flows');

  const paths = inventory.files.map((f) => f.path);
  assert.deepEqual(paths, ['.env.example', 'src/server.js', 'twiml/menu.xml']);

  const server = inventory.files.find((f) => f.path === 'src/server.js')!;
  assert.equal(server.language, 'javascript');
  const kinds = new Set(server.signals.map((s) => s.kind));
  assert.ok(kinds.has('import'));
  assert.ok(kinds.has('env_var'));
  assert.ok(kinds.has('webhook_header'));
  assert.ok(server.signals.some((s) => s.kind === 'import' && s.line === 2));

  const menu = inventory.files.find((f) => f.path === 'twiml/menu.xml')!;
  assert.deepEqual(menu.signals.map((s) => s.kind), ['markup']);
});

test('scan never reads real .env files, vendored code or lockfiles', () => {
  const root = prepareApp('twilio-node');
  const inventory = scan({ root, knowledge });
  const serialized = JSON.stringify(inventory);
  assert.ok(!serialized.includes('value-that-must-not-leak'));
  assert.ok(!inventory.files.some((f) => f.path.startsWith('node_modules/')));
  assert.ok(!inventory.files.some((f) => f.path === 'package-lock.json'));
  assert.ok(!inventory.files.some((f) => f.path === '.env'));
});

test('scan handles Python manifests and environment lookups', () => {
  const root = prepareApp('twilio-python');
  const inventory = scan({ root, knowledge });
  const twilio = inventory.providers[0];
  assert.deepEqual(twilio.packages, [{ ecosystem: 'pypi', name: 'twilio', version: '==9.3.0', manifest: 'requirements.txt' }]);
  assert.deepEqual(twilio.env_vars, ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_NUMBER']);
  const app = inventory.files.find((f) => f.path === 'app.py')!;
  assert.ok(app.signals.some((s) => s.kind === 'import' && s.line === 3));
});

test('scan output is deterministic and skips the excluded output folder', () => {
  const root = prepareApp('twilio-node');
  const first = scan({ root, knowledge, exclude: [join(root, 'twiml')] });
  const second = scan({ root, knowledge, exclude: [join(root, 'twiml')] });
  assert.deepEqual(first, second);
  assert.ok(!first.files.some((f) => f.path.startsWith('twiml/')));
});

test('scan reports no providers for an unrelated codebase', () => {
  const root = prepareApp('twilio-node');
  const inventory = scan({ root: join(root, 'twiml'), knowledge: { ...knowledge, competitors: [] } });
  assert.deepEqual(inventory.providers, []);
  assert.deepEqual(inventory.files, []);
});

test('markup limited to config files never matches ordinary source files', () => {
  const root = prepareApp('twilio-node');
  const gated = fixtureKnowledge();
  gated.competitors[0].detection.markup = [{ name: 'Serverless config', file_patterns: ['\\.twilioserverlessrc$'], content_patterns: ['.'] }];
  const inventory = scan({ root, knowledge: gated });
  assert.ok(!inventory.files.some((f) => f.signals.some((s) => s.kind === 'markup')));
});
