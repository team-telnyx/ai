/**
 * Runtime checks for the migrated twilio-node-contact-center app (Fastify,
 * TypeScript): run it with tsx, replay signed form-encoded TeXML callbacks
 * for the queue and conference routes, and call callBack() against a mock
 * Telnyx API to check the outbound call request (AMD, timeout, URL).
 */
import { execFileSync, spawn } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { CheckResult } from '../check.js';
import { fillEnv, freePort, mockTelnyxApi, telnyxRedirectPreload } from './shared.js';

const tsx = join(dirname(createRequire(import.meta.url).resolve('tsx/package.json')), 'dist', 'cli.mjs');

function sources(dir: string): string {
  const parts: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      if (['node_modules', 'telnyx-migration'].includes(name) || name.startsWith('.')) continue;
      const path = join(d, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.(ts|js)$/.test(name)) parts.push(readFileSync(path, 'utf8'));
    }
  };
  walk(dir);
  return parts.join('\n');
}

function runTsx(code: string, cwd: string, env: NodeJS.ProcessEnv, preload?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...(preload ? ['--import', preload] : []), tsx, '-e', code], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => child.kill(), 30_000);
    child.on('close', (code) => {
      clearTimeout(timer);
      code === 0 ? resolve(out) : reject(new Error(err.slice(-800) || `exit ${code}`));
    });
  });
}

export async function run(dir: string): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  try {
    execFileSync('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir, stdio: 'pipe', timeout: 180_000 });
    results.push({ name: 'npm install', ok: true });
  } catch (error) {
    return [{ name: 'npm install', ok: false, detail: String((error as { stderr?: Buffer }).stderr ?? error).slice(0, 600) }];
  }

  const code = sources(dir);
  const withoutComments = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  results.push({ name: 'no Twilio-hosted assets (twimlets) left', ok: !/twimlets\.com|twilio\.music/.test(withoutComments) });

  const api = await mockTelnyxApi((req) => ({ data: { call_sid: 'v3:e2e-out', call_control_id: 'v3:e2e-out', status: 'queued', ...req.body } }));
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    ...fillEnv(dir, {
      PORT: String(port),
      TELNYX_API_KEY: 'KEY_e2e_test',
      TELNYX_PUBLIC_KEY: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64'),
      TELNYX_BASE_URL: api.baseUrl,
      PUBLIC_BASE_URL: base,
    }),
  };
  const entry = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).main ?? 'src/index.ts';
  const child = spawn(process.execPath, [tsx, entry], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', (d) => (logs += d));
  child.stderr.on('data', (d) => (logs += d));

  try {
    const started = Date.now();
    let up = false;
    while (Date.now() - started < 20_000) {
      try {
        await fetch(`${base}/`, { signal: AbortSignal.timeout(500) });
        up = true;
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 250));
      }
    }
    results.push({ name: 'app starts', ok: up, detail: up ? undefined : logs.slice(-800) });
    if (!up) return results;

    const post = async (path: string, fields: Record<string, string>, signed = true) => {
      const body = new URLSearchParams({ CallSid: 'v3:e2e', CallControlId: 'v3:e2e', AccountSid: 'acct', From: '+15557770000', To: '+15558880000', ...fields }).toString();
      const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
      if (signed) {
        const timestamp = String(Math.floor(Date.now() / 1000));
        headers['telnyx-timestamp'] = timestamp;
        headers['telnyx-signature-ed25519'] = sign(null, Buffer.from(`${timestamp}|${body}`), privateKey).toString('base64');
      }
      const response = await fetch(`${base}${path}`, { method: 'POST', headers, body });
      return { status: response.status, text: await response.text() };
    };
    const expect = async (name: string, path: string, fields: Record<string, string>, test: (t: string, status: number) => boolean, signed = true) => {
      try {
        const r = await post(path, fields, signed);
        const ok = test(r.text, r.status);
        results.push({ name, ok, detail: ok ? undefined : `HTTP ${r.status}: ${r.text.slice(0, 300)}` });
      } catch (error) {
        results.push({ name, ok: false, detail: (error as Error).message });
      }
    };
    const xml = (t: string, s: number) => s === 200 && /<Response[\s>]/.test(t);

    await expect('unsigned webhook is rejected', '/calls/inbound', {}, (_t, s) => s >= 400 && s < 500, false);
    await expect('caller is queued in "support"', '/calls/inbound', {}, (t, s) => xml(t, s) && /<Enqueue[^>]*>\s*support\s*<\/Enqueue>/.test(t));
    await expect('agent takes the next caller from "support"', '/calls/agent-ready', {}, (t, s) => xml(t, s) && /<Dial[\s>][\s\S]*<Queue[^>]*>\s*support\s*<\/Queue>/.test(t));
    await expect('supervisor starts the recorded huddle', '/calls/huddle', { role: 'supervisor' }, (t, s) =>
      xml(t, s) && /<Conference[^>]*startConferenceOnEnter="true"[^>]*>\s*team-huddle\s*<\/Conference>/.test(t) && /record="record-from-start"/.test(t));
    await expect('agent joins without starting the huddle', '/calls/huddle', { role: 'agent' }, (t, s) => xml(t, s) && /startConferenceOnEnter="false"/.test(t));

    try {
      await runTsx(`(async () => { const m = await import('./${entry}'); const r = await m.callBack('+15551112222'); console.log(JSON.stringify(r ?? null)); process.exit(0); })().catch((e) => { console.error(e); process.exit(1); });`, dir, { ...env, PORT: '0' }, telnyxRedirectPreload(api.baseUrl));
      const call = api.recorded.find((r) => r.method === 'POST' && /\/(texml\/)?(accounts\/[^/]+\/)?calls(\/|$)/i.test(r.path));
      const b = (call?.body ?? {}) as Record<string, unknown>;
      const get = (...keys: string[]) => keys.map((k) => b[k]).find((v) => v !== undefined);
      const problems = [
        !call && `no call request (API calls: ${api.recorded.map((r) => `${r.method} ${r.path}`).join(', ')})`,
        call && get('To', 'to') !== '+15551112222' && `to=${get('To', 'to')}`,
        call && !get('MachineDetection', 'answering_machine_detection') && 'no answering-machine detection',
        call && String(get('Timeout', 'timeout_secs')) !== '25' && `timeout=${get('Timeout', 'timeout_secs')}`,
        call && !String(get('Url', 'url', 'webhook_url') ?? '').split('?')[0].endsWith('/calls/inbound') && `url=${get('Url', 'url', 'webhook_url')}`,
      ].filter(Boolean);
      results.push({ name: 'callBack places the call with AMD, 25 s timeout and the queue URL', ok: problems.length === 0, detail: problems.join('; ') || undefined });
    } catch (error) {
      results.push({ name: 'callBack places the call with AMD, 25 s timeout and the queue URL', ok: false, detail: (error as Error).message });
    }
  } finally {
    child.kill();
    api.close();
  }
  return results;
}
