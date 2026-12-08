import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Adds entries to the output folder's .gitignore, creating it if needed and keeping what is there:
 * each command adds its own (export and usage: provider-config/ and usage.json; setup: telnyx.env),
 * in whatever order they run.
 */
export function ignoreInGit(outDir: string, entries: string[]): void {
  const path = join(outDir, '.gitignore');
  mkdirSync(outDir, { recursive: true });
  const current = existsSync(path) ? readFileSync(path, 'utf8') : '# Written by telnyx-migrate: local secrets, provider configuration and usage stay out of git.\n';
  const lines = new Set(current.split('\n').map((l) => l.trim()));
  const added = entries.filter((e) => !lines.has(e));
  if (added.length === 0) return;
  writeFileSync(path, `${current === '' || current.endsWith('\n') ? current : `${current}\n`}${added.join('\n')}\n`);
}
