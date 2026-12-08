import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plan } from './plan.js';
import { resourcesFor, setupFlowIds, setupScript, setupTitle, setupUrls } from './render/setup.js';

/**
 * `telnyx-migrate setup`: runs the SETUP.md script with the standard `telnyx` CLI. Without apply it
 * only lists what it would create. Every resource is free configuration; nothing buys numbers.
 */

export interface SetupOptions {
  apply: boolean;
  outDir: string;
  env: Record<string, string | undefined>;
  out: (text: string) => void;
  err: (text: string) => void;
  /** How the person runs this tool, for the messages ("npx @telnyx/migrate"). */
  self: string;
}

const DEFAULTS: Record<string, string> = { PREFIX: 'migration', COUNTRY: 'US' };

export function runSetup(plan: Plan, options: SetupOptions): number {
  const { out, err, env, outDir, self } = options;
  const resources = resourcesFor(setupFlowIds(plan));
  if (resources.length === 0) {
    out('This plan needs no Telnyx configuration that can be created up front. Nothing to do.');
    return 0;
  }
  const urls = setupUrls(resources);
  const values: Record<string, string> = {};
  for (const name of ['PREFIX', 'COUNTRY']) values[name] = env[name] || DEFAULTS[name];
  const missing: string[] = [];
  for (const { name } of urls) {
    const value = env[name] ?? '';
    if (!/^https?:\/\/\S+$/.test(value) || value.includes('CHANGE-ME')) missing.push(name);
    else values[name] = value;
  }

  out(`${options.apply ? 'Creating' : 'Would create'} in Telnyx (free configuration, all reversible):`);
  for (const resource of resources) out(`  - ${setupTitle(resource)}`);
  out(`Names start with "${values.PREFIX}" (PREFIX); destinations allowed: ${values.COUNTRY} (COUNTRY).`);
  if (urls.length > 0) {
    out('Webhooks:');
    for (const { name, purpose } of urls) out(`  ${name}=${values[name] ?? '(not set)'}  # ${purpose}`);
  }
  if (missing.length > 0) {
    err(`Set ${missing.join(', ')} in the environment to the full http(s) URL of the route your migrated app serves for each.`);
    return 1;
  }
  if (!options.apply) {
    out(`Nothing was created. Run \`${self} setup --apply\` to create it; the IDs go to ${join(outDir, 'telnyx.env')}.`);
    return 0;
  }

  // The IDs and undo script must be writable before anything is created, or a run could leave
  // resources with no record of them (e.g. --out naming a folder that doesn't exist yet).
  try {
    mkdirSync(outDir, { recursive: true });
    accessSync(outDir, constants.W_OK);
  } catch (error) {
    err(`Can't write to ${outDir}: ${(error as Error).message}. Nothing was created.`);
    return 1;
  }
  // A second run would create a second set and overwrite the IDs and undo script of the first.
  const earlier = ['telnyx.env', 'telnyx-undo.sh'].filter((name) => existsSync(join(outDir, name)));
  if (earlier.length > 0) {
    err(`${earlier.map((name) => join(outDir, name)).join(' and ')} already exist from an earlier run. Nothing was created.`);
    err(`Run \`bash ${join(outDir, 'telnyx-undo.sh')}\` to delete what that run created, or move these files away, then try again.`);
    return 1;
  }
  if (!env.TELNYX_API_KEY) {
    err('Set TELNYX_API_KEY first. Nothing was created.');
    return 1;
  }
  const probe = spawnSync('telnyx', ['--version'], { env, encoding: 'utf8' });
  if (probe.error || probe.status !== 0) {
    err('The `telnyx` CLI was not found. Install a release binary from https://github.com/team-telnyx/telnyx-cli, or run `go install github.com/team-telnyx/telnyx-cli/cmd/telnyx@latest`. Nothing was created.');
    return 1;
  }
  if (resources.includes('credential_connection') && spawnSync('openssl', ['version'], { env }).status !== 0) {
    err('`openssl` is needed to generate the SIP credentials. Nothing was created.');
    return 1;
  }

  const result = spawnSync('bash', ['-c', setupScript(resources, 'apply').join('\n')], {
    env: { ...env, ...values },
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  const lines = (result.stdout ?? '').split('\n');
  const envLines = lines.filter((l) => l.startsWith('ENV:')).map((l) => l.slice(4));
  // Newest first, so dependants (an application using the profile) go before what they use.
  const undo = lines.filter((l) => l.startsWith('UNDO:')).map((l) => l.slice(5)).reverse();
  const undoScript = ['#!/usr/bin/env bash', '# Written by telnyx-migrate setup --apply: deletes what it created, newest first.', 'set -euo pipefail', ...undo, ''].join('\n');

  if (result.error || result.status !== 0) {
    err(`telnyx CLI failed:\n${(result.stderr || result.error?.message || '').trim()}`);
    if (undo.length > 0) {
      writeFileSync(join(outDir, 'telnyx-undo.sh'), undoScript, { mode: 0o755 });
      err(`Created before the failure, and not deleted: ${undo.length} resource(s). To delete them, run: bash ${join(outDir, 'telnyx-undo.sh')}`);
    } else {
      err('Nothing was created.');
    }
    return 1;
  }

  const envPath = join(outDir, 'telnyx.env');
  writeFileSync(envPath, `# Written by telnyx-migrate setup --apply. Copy into your app's .env; never commit it.\n${envLines.join('\n')}\n`, { mode: 0o600 });
  writeFileSync(join(outDir, 'telnyx-undo.sh'), undoScript, { mode: 0o755 });
  ignoreInGit(outDir, ['telnyx.env']);
  out(`Created ${undo.length} resource(s). IDs are in ${envPath}; copy them into your app's .env.`);
  out(`To delete everything this created: bash ${join(outDir, 'telnyx-undo.sh')}`);
  out('Still needs a person: buying or porting numbers and any registrations (see "Needs a person" in SETUP.md).');
  return 0;
}

/** Adds entries to the output folder's .gitignore, creating it if needed. */
function ignoreInGit(outDir: string, entries: string[]): void {
  const path = join(outDir, '.gitignore');
  const current = existsSync(path) ? readFileSync(path, 'utf8') : '# Written by telnyx-migrate: local secrets and provider data stay out of git.\n';
  const lines = new Set(current.split('\n').map((l) => l.trim()));
  const added = entries.filter((e) => !lines.has(e));
  if (added.length === 0) return;
  writeFileSync(path, `${current.endsWith('\n') ? current : `${current}\n`}${added.join('\n')}\n`);
}
