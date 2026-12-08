import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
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

  // Only template suffixes are read: .env.production and friends hold real secrets too.
  for (const name of ['.env.production', '.env.staging', '.env.development', '.env.test']) {
    writeFileSync(join(root, name), 'TWILIO_AUTH_TOKEN=production-secret\n');
  }
  writeFileSync(join(root, '.env.sample'), 'TWILIO_AUTH_TOKEN=\n');
  const again = scan({ root, knowledge });
  assert.ok(!JSON.stringify(again).includes('production-secret'));
  assert.deepEqual(again.files.filter((f) => f.path.startsWith('.env')).map((f) => f.path).sort(), ['.env.example', '.env.sample']);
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

test('scan reads mobile manifests and client SDK imports (CocoaPods, SwiftPM, Gradle catalogs, pub)', () => {
  const root = mkdtempSync(join(tmpdir(), 'telnyx-migrate-mobile-'));
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  write('ios/Podfile', "platform :ios, '15.0'\ntarget 'App' do\n  pod 'TwilioVoice', '~> 6.12'\n  pod 'TwilioVoiceLookalike'\nend\n");
  write('ios/App.xcodeproj/project.pbxproj', 'repositoryURL = "https://github.com/twilio/twilio-voice-ios.git";\n');
  write('ios/App/CallManager.swift', 'import UIKit\nimport TwilioVoice\n');
  write('android/gradle/libs.versions.toml', '[libraries]\ntwilio-voice = { group = "com.twilio", name = "voice-android", version.ref = "twilio" }\n');
  write('android/app/src/main/java/com/acme/Calls.kt', 'package com.acme\nimport com.twilio.voice.Voice\n');
  write('flutter/pubspec.yaml', 'name: app\ndependencies:\n  flutter:\n    sdk: flutter\n  twilio_voice: ^0.2.0\n');
  write('flutter/lib/calls.dart', "import 'package:twilio_voice/twilio_voice.dart';\n");

  const inventory = scan({ root, knowledge: fixtureKnowledge(), toolVersion: 'test' });
  const packages = inventory.providers.find((p) => p.competitor === 'twilio')?.packages ?? [];
  const byEcosystem = Object.fromEntries(packages.map((p) => [p.ecosystem, p]));
  assert.equal(byEcosystem.cocoapods?.name, 'TwilioVoice');
  assert.equal(byEcosystem.cocoapods?.version, '~> 6.12');
  assert.equal(byEcosystem.swiftpm?.name, 'github.com/twilio/twilio-voice-ios');
  assert.equal(byEcosystem.maven?.manifest, 'android/gradle/libs.versions.toml');
  assert.equal(byEcosystem.pub?.version, '^0.2.0');
  assert.equal(packages.length, 4, 'the look-alike pod must not match');

  const languages = Object.fromEntries(inventory.files.map((f) => [f.path, f.language]));
  assert.equal(languages['ios/App/CallManager.swift'], 'swift');
  assert.equal(languages['android/app/src/main/java/com/acme/Calls.kt'], 'kotlin');
  assert.equal(languages['flutter/lib/calls.dart'], 'dart');
  for (const path of ['android/app/src/main/java/com/acme/Calls.kt', 'ios/App/CallManager.swift', 'flutter/lib/calls.dart']) {
    const file = inventory.files.find((f) => f.path === path);
    assert.ok(file?.signals.some((s) => s.kind === 'import'), `${path} should have an import signal`);
  }
});

test('Android resource XML never counts as call-control markup', () => {
  const root = mkdtempSync(join(tmpdir(), 'telnyx-migrate-android-res-'));
  mkdirSync(join(root, 'app/src/main/res/layout'), { recursive: true });
  writeFileSync(
    join(root, 'app/src/main/res/layout/main.xml'),
    '<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android">\n  <EditText android:inputType="phone" />\n  <Gather />\n</LinearLayout>\n',
  );
  const inventory = scan({ root, knowledge: fixtureKnowledge(), toolVersion: 'test' });
  assert.equal(inventory.providers.length, 0);
});

test('a file that only names a provider is weak evidence, kept only when the provider is confirmed elsewhere', () => {
  const root = mkdtempSync(join(tmpdir(), 'telnyx-migrate-mentions-'));
  writeFileSync(join(root, 'notify.py'), 'from twilio.rest import Client\n');
  writeFileSync(join(root, 'handlers.py'), 'def handle(event):\n    # Twilio posts form data here\n    return event\n');
  writeFileSync(join(root, 'twilionator.py'), 'TWILIONATOR = 1\n');
  writeFileSync(join(root, 'header.py'), '# Copyright (c) 2019 Twilio, Inc. All rights reserved.\nx = 1\n');
  writeFileSync(join(root, 'other.py'), 'plivo_backup = None  # plivo is not used elsewhere\n');
  const inventory = scan({ root, knowledge: fixtureKnowledge(), toolVersion: 'test' });
  const byPath = Object.fromEntries(inventory.files.map((f) => [f.path, f]));
  assert.deepEqual(byPath['handlers.py']?.signals.map((s) => [s.kind, s.line]), [['mention', 2]]);
  assert.equal(byPath['twilionator.py'], undefined, 'word boundaries');
  assert.equal(byPath['header.py'], undefined, 'copyright headers are not usage');
  assert.equal(byPath['other.py'], undefined, 'unconfirmed providers are dropped');
  assert.deepEqual(inventory.providers.map((p) => p.competitor), ['twilio']);
});

test('pub versions are read, and a bare word is not a version', () => {
  const root = mkdtempSync(join(tmpdir(), 'telnyx-migrate-pub-'));
  writeFileSync(join(root, 'pubspec.yaml'), 'name: app\ndependencies:\n  twilio_voice: 1.2.3\n');
  const inventory = scan({ root, knowledge: fixtureKnowledge(), toolVersion: 'test' });
  assert.equal(inventory.providers[0]?.packages[0]?.version, '1.2.3');
  writeFileSync(join(root, 'pubspec.yaml'), 'name: app\ndependencies:\n  twilio_voice: dev\n');
  assert.equal(scan({ root, knowledge: fixtureKnowledge(), toolVersion: 'test' }).providers[0]?.packages[0]?.version, null);
});

test('"bandwidth" as an ordinary word is not a Bandwidth mention (shipped knowledge)', async () => {
  const { loadKnowledge, defaultKnowledgeRoot } = await import('../src/knowledge.js');
  const shipped = loadKnowledge(defaultKnowledgeRoot());
  const root = mkdtempSync(join(tmpdir(), 'telnyx-migrate-bw-'));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { 'bandwidth-sdk': '^1.0.0' } }));
  writeFileSync(join(root, 'video.js'), '// limit upload bandwidth to 2 Mbps\nexport const maxBandwidth = 2;\n');
  writeFileSync(join(root, 'sms.js'), '// Bandwidth messaging client settings\nconst BW_ACCOUNT_ID = process.env.BW_ACCOUNT_ID;\n');
  const inventory = scan({ root, knowledge: shipped, toolVersion: 'test' });
  const flagged = inventory.files.filter((f) => f.competitors.includes('bandwidth')).map((f) => f.path).sort();
  assert.deepEqual(flagged, ['sms.js']);
});
