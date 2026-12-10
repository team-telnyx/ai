/** Helpers shared by the fixture runtime checks. */
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { join } from 'node:path';
import type { CheckResult } from '../check.js';

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.listen(0, () => {
      const address = server.address();
      server.close(() => (typeof address === 'object' && address ? resolve(address.port) : reject(new Error('no port'))));
    });
  });
}

/** The value given to any *SECRET* or *TOKEN* variable a migration adds (URL tokens, shared tool headers). */
export const E2E_SECRET = 'e2e-shared-secret';

/**
 * Ways a migrated app may expect that shared secret, as its MIGRATION_NOTES describe:
 * none (signature only), a ?token= on the configured URL, or a header.
 */
export function secretVariants(path: string): { path: string; headers: Record<string, string> }[] {
  const sep = path.includes('?') ? '&' : '?';
  return [
    { path, headers: {} },
    { path: `${path}${sep}token=${E2E_SECRET}`, headers: {} },
    { path, headers: { 'x-tool-secret': E2E_SECRET, 'x-webhook-secret': E2E_SECRET, 'x-api-key': E2E_SECRET, authorization: `Bearer ${E2E_SECRET}` } },
    { path: `${path}${sep}token=${E2E_SECRET}`, headers: { 'x-tool-secret': E2E_SECRET, 'x-webhook-secret': E2E_SECRET, authorization: `Bearer ${E2E_SECRET}` } },
  ];
}

/** Values for every variable named in .env.example that the check doesn't set itself. */
export function fillEnv(dir: string, base: Record<string, string>, number = '+15559870000'): Record<string, string> {
  const env: Record<string, string> = {};
  const path = join(dir, '.env.example');
  if (existsSync(path)) {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const name = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/.exec(line)?.[1];
      if (!name || name in base) continue;
      env[name] = /SECRET|TOKEN/.test(name) ? E2E_SECRET : /NUMBER|FROM|PHONE/.test(name) ? number : /URL/.test(name) ? 'http://127.0.0.1' : /PROFILE|_ID$|SID/.test(name) ? randomUUID() : 'e2e';
    }
  }
  return { ...env, ...base };
}

/** Creates a virtualenv in <dir>/.venv-e2e and installs the project; returns the python path or a failed result. */
export function pythonEnv(dir: string, extra: string[] = []): { python: string } | CheckResult {
  const python = join(dir, '.venv-e2e', 'bin', 'python');
  try {
    execFileSync('python3', ['-m', 'venv', '.venv-e2e'], { cwd: dir, stdio: 'pipe' });
    const install = existsSync(join(dir, 'requirements.txt')) ? ['-r', 'requirements.txt'] : ['.'];
    execFileSync(python, ['-m', 'pip', 'install', '-q', '--disable-pip-version-check', ...install, ...extra], { cwd: dir, stdio: 'pipe', timeout: 300_000 });
    return { python };
  } catch (error) {
    return { name: 'pip install', ok: false, detail: String((error as { stderr?: Buffer }).stderr ?? error).slice(-600) };
  }
}

/** Runs Python without blocking this process (the mock API lives here). Resolves with stdout. */
export function runPython(python: string, code: string, cwd: string, env: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(python, ['-c', code], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => child.kill(), 60_000);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(err.slice(-800) || `exit ${code}`));
    });
  });
}

export interface Recorded {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown>;
}

/** A local stand-in for api.telnyx.com/v2. The handler returns the JSON `data` to send back. */
export async function mockTelnyxApi(handle: (req: Recorded) => { status?: number; data: unknown }): Promise<{ baseUrl: string; recorded: Recorded[]; close: () => void }> {
  const recorded: Recorded[] = [];
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      let body: Record<string, unknown> = {};
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch {
        body = { raw };
      }
      const url = new URL(req.url ?? '/', 'http://mock');
      const entry = { method: req.method ?? '', path: url.pathname, query: url.searchParams, body };
      recorded.push(entry);
      const { status = 200, data } = handle(entry);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(status < 300 ? { data } : { errors: [data] }));
    });
  });
  const port = await freePort();
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', () => r()));
  return { baseUrl: `http://127.0.0.1:${port}/v2`, recorded, close: () => server.close() };
}

/**
 * A Node preload that sends any request for api.telnyx.com to the mock API, so
 * migrated code that calls the REST API directly (not through the SDK, which
 * honours TELNYX_BASE_URL) is checked too, and no check reaches real Telnyx.
 * Pass the returned path to node with --import.
 */
export function telnyxRedirectPreload(mockBaseUrl: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'telnyx-e2e-preload-'));
  const file = join(dir, 'redirect.mjs');
  writeFileSync(
    file,
    `const real = globalThis.fetch;
const target = ${JSON.stringify(mockBaseUrl)};
globalThis.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (/^https:\\/\\/api\\.telnyx\\.com\\/v2/.test(url)) return real(url.replace(/^https:\\/\\/api\\.telnyx\\.com\\/v2/, target), init);
  return real(input, init);
};
`,
  );
  return file;
}
