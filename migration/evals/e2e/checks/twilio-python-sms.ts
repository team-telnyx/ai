/**
 * Runtime checks for the migrated twilio-python-sms app: install it in a
 * virtualenv, point the Telnyx SDK at a local mock API (TELNYX_BASE_URL), start
 * the Flask app, replay signed JSON messaging webhooks, and check the API calls
 * the app makes.
 */
import { execFileSync, spawn } from 'node:child_process';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { join } from 'node:path';
import type { CheckResult } from '../check.js';

const CUSTOMER = '+15551230000';
const OUR_NUMBER = '+15559870000';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.listen(0, () => {
      const address = server.address();
      server.close(() => (typeof address === 'object' && address ? resolve(address.port) : reject(new Error('no port'))));
    });
  });
}

/** Values for every variable named in .env.example that the check doesn't set itself. */
function fillEnv(dir: string, base: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  const path = join(dir, '.env.example');
  if (existsSync(path)) {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const name = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/.exec(line)?.[1];
      if (!name || name in base) continue;
      env[name] = /NUMBER|FROM|PHONE/.test(name) ? OUR_NUMBER : /URL/.test(name) ? 'http://127.0.0.1' : /PROFILE|_ID$|SID/.test(name) ? randomUUID() : 'e2e';
    }
  }
  return { ...env, ...base };
}

function runPython(python: string, code: string, cwd: string, env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(python, ['-c', code], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => child.kill(), 30_000);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(err.slice(-600) || `exit ${code}`));
    });
  });
}

interface Recorded {
  method: string;
  path: string;
  body: Record<string, unknown>;
}

export async function run(dir: string): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  const python = join(dir, '.venv-e2e', 'bin', 'python');
  try {
    execFileSync('python3', ['-m', 'venv', '.venv-e2e'], { cwd: dir, stdio: 'pipe' });
    const install = existsSync(join(dir, 'requirements.txt')) ? ['-r', 'requirements.txt'] : ['.'];
    execFileSync(python, ['-m', 'pip', 'install', '-q', '--disable-pip-version-check', ...install], { cwd: dir, stdio: 'pipe', timeout: 300_000 });
    results.push({ name: 'pip install', ok: true });
  } catch (error) {
    results.push({ name: 'pip install', ok: false, detail: String((error as { stderr?: Buffer }).stderr ?? error).slice(-600) });
    return results;
  }

  // Mock Telnyx API.
  const recorded: Recorded[] = [];
  const api = createServer((req: IncomingMessage, res: ServerResponse) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      let body: Record<string, unknown> = {};
      try {
        body = raw ? JSON.parse(raw) : {};
      } catch {
        body = { raw };
      }
      recorded.push({ method: req.method ?? '', path: req.url ?? '', body });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: { id: `msg-${recorded.length}`, record_type: 'message', to: [{ phone_number: body.to, status: 'queued' }], text: body.text } }));
    });
  });
  const apiPort = await freePort();
  await new Promise<void>((r) => api.listen(apiPort, '127.0.0.1', () => r()));

  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const appPort = await freePort();
  const base = `http://127.0.0.1:${appPort}`;
  const env = {
    ...process.env,
    ...fillEnv(dir, {
      TELNYX_API_KEY: 'KEY_e2e_test',
      TELNYX_PUBLIC_KEY: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64'),
      TELNYX_BASE_URL: `http://127.0.0.1:${apiPort}/v2`,
      PUBLIC_BASE_URL: base,
    }),
  };
  const child = spawn(python, ['-m', 'flask', '--app', 'app.web', 'run', '--port', String(appPort)], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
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

    const webhook = async (path: string, eventType: string, payload: Record<string, unknown>, signed = true) => {
      const body = JSON.stringify({
        data: { event_type: eventType, id: randomUUID(), occurred_at: new Date().toISOString(), payload, record_type: 'event' },
        meta: { attempt: 1, delivered_to: `${base}${path}` },
      });
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (signed) {
        const timestamp = String(Math.floor(Date.now() / 1000));
        headers['telnyx-timestamp'] = timestamp;
        headers['telnyx-signature-ed25519'] = sign(null, Buffer.from(`${timestamp}|${body}`), privateKey).toString('base64');
      }
      const response = await fetch(`${base}${path}`, { method: 'POST', headers, body });
      return { status: response.status, text: await response.text() };
    };
    const inbound = (text: string) => ({
      id: randomUUID(), direction: 'inbound', type: 'SMS', text,
      from: { phone_number: CUSTOMER, carrier: 'T-Mobile', line_type: 'Wireless' },
      to: [{ phone_number: OUR_NUMBER, status: 'webhook_delivered' }],
    });
    const sends = () => recorded.filter((r) => r.method === 'POST' && /\/messages\/?$/.test(r.path));
    const check = async (name: string, fn: () => Promise<boolean | string>) => {
      try {
        const outcome = await fn();
        results.push({ name, ok: outcome === true, detail: outcome === true ? undefined : String(outcome) });
      } catch (error) {
        results.push({ name, ok: false, detail: (error as Error).message });
      }
    };

    await check('unsigned webhook is rejected', async () => {
      const r = await webhook('/sms/inbound', 'message.received', inbound('STATUS'), false);
      return (r.status >= 400 && r.status < 500) || `HTTP ${r.status}: ${r.text.slice(0, 200)}`;
    });
    await check('STATUS gets the order status by API', async () => {
      const before = sends().length;
      const r = await webhook('/sms/inbound', 'message.received', inbound('status'));
      const sent = sends().slice(before);
      if (r.status >= 300) return `HTTP ${r.status}: ${r.text.slice(0, 200)}\n${logs.slice(-400)}`;
      return sent.some((s) => s.body.to === CUSTOMER && /out for delivery/i.test(String(s.body.text))) || `API calls: ${JSON.stringify(sent).slice(0, 300)}`;
    });
    await check('STOP sends nothing', async () => {
      const before = sends().length;
      const r = await webhook('/sms/inbound', 'message.received', inbound('STOP'));
      return (r.status < 300 && sends().length === before) || `HTTP ${r.status}, ${sends().length - before} message(s) sent`;
    });
    await check('delivery receipt is accepted', async () => {
      const r = await webhook('/sms/status', 'message.finalized', { id: 'msg-1', direction: 'outbound', to: [{ phone_number: CUSTOMER, status: 'delivered' }], errors: [] });
      return r.status < 300 || `HTTP ${r.status}: ${r.text.slice(0, 200)}`;
    });
    await check('failed delivery is accepted', async () => {
      const r = await webhook('/sms/status', 'message.finalized', { id: 'msg-2', direction: 'outbound', to: [{ phone_number: CUSTOMER, status: 'delivery_failed' }], errors: [{ code: '40300', title: 'Blocked due to STOP message' }] });
      return r.status < 300 || `HTTP ${r.status}: ${r.text.slice(0, 200)}`;
    });
    await check('send_order_update sends an MMS with a status webhook', async () => {
      const before = sends().length;
      // Async: the mock API runs in this process, so a blocking spawn would deadlock it.
      await runPython(python, "from app.messaging import send_order_update; print(send_order_update('+15551112222', 'A1', 'https://example.com/i.png'))", dir, env);
      const sent = sends().slice(before).at(-1)?.body;
      if (!sent) return 'no API call';
      const problems = [
        sent.to !== '+15551112222' && `to=${sent.to}`,
        !/A1/.test(String(sent.text)) && 'text lacks the order id',
        !(Array.isArray(sent.media_urls) && sent.media_urls.includes('https://example.com/i.png')) && 'media_urls missing',
        !String(sent.webhook_url ?? '').endsWith('/sms/status') && `webhook_url=${sent.webhook_url}`,
        !(sent.from || sent.messaging_profile_id) && 'no from or messaging_profile_id',
      ].filter(Boolean);
      return problems.length === 0 || problems.join('; ');
    });
  } finally {
    child.kill();
    api.close();
  }
  return results;
}
