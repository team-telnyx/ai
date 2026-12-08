import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadKnowledge } from '../src/knowledge.js';

const here = dirname(fileURLToPath(import.meta.url));

// Tests that run the CLI without their own env read process.env, so a developer's
// FORCE_COLOR or NO_COLOR would change the output they check. Tests that need
// colour pass it explicitly.
delete process.env.FORCE_COLOR;
delete process.env.NO_COLOR;

export const FIXTURE_KNOWLEDGE = join(here, 'fixtures', 'knowledge');

export function fixtureKnowledge() {
  return loadKnowledge(FIXTURE_KNOWLEDGE);
}

/**
 * Copies a fixture app to a temp dir and adds files git can't track: a real
 * .env with a value that must never be read, and a vendored node_modules copy
 * that must be skipped.
 */
export function prepareApp(name: string): string {
  const dir = mkdtempSync(join(tmpdir(), `telnyx-migrate-${name}-`));
  cpSync(join(here, 'fixtures', 'apps', name), dir, { recursive: true });
  writeFileSync(join(dir, '.env'), 'TWILIO_AUTH_TOKEN=value-that-must-not-leak\n');
  mkdirSync(join(dir, 'node_modules', 'twilio'), { recursive: true });
  writeFileSync(join(dir, 'node_modules', 'twilio', 'index.js'), "module.exports = require('twilio/lib');\n");
  return dir;
}
