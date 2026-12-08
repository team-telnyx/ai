/**
 * Runtime checks for the migrated mixed-twilio-vapi app: serve the exported
 * Express app, replay a signed TeXML callback for the media-stream route and a
 * signed webhook-tool call, and call remindAppointment() against a mock
 * Telnyx API to check that an AI assistant call is placed with the
 * appointment details.
 */
import { execFileSync, spawn } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import type { CheckResult } from '../check.js';
import { fillEnv, freePort, mockTelnyxApi, secretVariants, telnyxRedirectPreload } from './shared.js';

const CUSTOMER = '+15551234567';
const DATE = '2026-12-10';

function runNode(code: string, cwd: string, env: NodeJS.ProcessEnv, preload?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...(preload ? ['--import', preload] : []), '--input-type=module', '-e', code], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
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

  const api = await mockTelnyxApi((req) => {
    if (/\/ai\/assistants\/?$/.test(req.path) && req.method === 'POST') return { data: { id: 'assistant-e2e', ...req.body } };
    if (/\/texml\/ai_calls\//.test(req.path)) return { data: { call_sid: 'v3:e2e', status: 'queued', from: req.body.From, to: req.body.To } };
    return { data: { id: 'e2e', ...req.body } };
  });
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    ...fillEnv(dir, {
      TELNYX_API_KEY: 'KEY_e2e_test',
      TELNYX_PUBLIC_KEY: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64'),
      TELNYX_BASE_URL: api.baseUrl,
      PUBLIC_BASE_URL: base,
      PUBLIC_HOST: `127.0.0.1:${port}`,
    }),
  };
  const server = spawn(process.execPath, ['--input-type=module', '-e', `const m = await import('./src/inbound.js'); m.default.listen(${port});`], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  server.stdout.on('data', (d) => (logs += d));
  server.stderr.on('data', (d) => (logs += d));

  const signed = (body: string): Record<string, string> => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    return { 'telnyx-timestamp': timestamp, 'telnyx-signature-ed25519': sign(null, Buffer.from(`${timestamp}|${body}`), privateKey).toString('base64') };
  };
  const check = async (name: string, fn: () => Promise<true | string>) => {
    try {
      const outcome = await fn();
      results.push({ name, ok: outcome === true, detail: outcome === true ? undefined : outcome });
    } catch (error) {
      results.push({ name, ok: false, detail: (error as Error).message });
    }
  };

  try {
    const started = Date.now();
    let up = false;
    while (Date.now() - started < 15_000) {
      try {
        await fetch(`${base}/`, { signal: AbortSignal.timeout(500) });
        up = true;
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    results.push({ name: 'app starts', ok: up, detail: up ? undefined : logs.slice(-800) });
    if (!up) return results;

    await check('front desk streams audio to /media', async () => {
      const body = new URLSearchParams({ CallSid: 'v3:e2e', CallControlId: 'v3:e2e', From: '+15557770000', To: '+15558880000' }).toString();
      let r!: Response;
      for (const v of secretVariants('/twilio/voice')) {
        r = await fetch(`${base}${v.path}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...v.headers, ...signed(body) }, body });
        if (r.status !== 401 && r.status !== 403) break;
      }
      const text = await r.text();
      return (r.status === 200 && /<Connect[\s>][\s\S]*<Stream[^>]*url="wss:\/\/[^"]*\/media"/.test(text)) || `HTTP ${r.status}: ${text.slice(0, 300)}`;
    });
    await check('unsigned tool call is rejected', async () => {
      const r = await fetch(`${base}/vapi/tools`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: DATE }) });
      return (r.status >= 400 && r.status < 500) || `HTTP ${r.status}`;
    });
    await check('signed tool call returns the result to the assistant', async () => {
      const body = JSON.stringify({ date: DATE });
      let r!: Response;
      for (const v of secretVariants('/vapi/tools')) {
        r = await fetch(`${base}${v.path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-telnyx-call-control-id': 'v3:e2e', ...v.headers, ...signed(body) }, body });
        if (r.status !== 401 && r.status !== 403) break;
      }
      const text = await r.text();
      return (r.status < 300 && /Rescheduled/.test(text)) || `HTTP ${r.status}: ${text.slice(0, 300)}`;
    });
    await check('remindAppointment places a Telnyx AI call with the appointment details', async () => {
      await runNode(`const m = await import('./src/outbound.js'); await m.remindAppointment('${CUSTOMER}', { date: '${DATE}' }); process.exit(0);`, dir, env, telnyxRedirectPreload(api.baseUrl));
      const call = api.recorded.find((r) => /\/texml\/ai_calls\//.test(r.path) || (/\/calls\/?$/.test(r.path) && r.method === 'POST'));
      const everything = JSON.stringify(api.recorded.map((r) => r.body));
      const problems = [
        !call && `no AI call (API calls: ${api.recorded.map((r) => `${r.method} ${r.path}`).join(', ')})`,
        call && JSON.stringify(call.body).indexOf(CUSTOMER) < 0 && 'customer number not in the call request',
        !everything.includes(DATE) && 'appointment date not sent (greeting or dynamic variables)',
      ].filter(Boolean);
      return problems.length === 0 || problems.join('; ');
    });
  } finally {
    server.kill();
    api.close();
  }
  return results;
}
