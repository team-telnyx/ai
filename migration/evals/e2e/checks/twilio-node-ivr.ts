/**
 * Runtime checks for the migrated twilio-node-ivr app: install it, start it
 * with a test Ed25519 key, and replay signed, form-encoded TeXML webhooks
 * (as Telnyx sends them) against the IVR routes.
 */
import { execFileSync, spawn } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createServer } from 'node:net';
import { join } from 'node:path';
import type { CheckResult } from '../check.js';

const SALES = '+15550001111';
const SUPPORT = '+15550002222';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, () => {
      const address = server.address();
      server.close(() => (typeof address === 'object' && address ? resolve(address.port) : reject(new Error('no port'))));
    });
  });
}

export async function run(dir: string): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  try {
    execFileSync('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', '--loglevel=error'], { cwd: dir, stdio: 'pipe', timeout: 180_000 });
    results.push({ name: 'npm install', ok: true });
  } catch (error) {
    results.push({ name: 'npm install', ok: false, detail: String((error as { stderr?: Buffer }).stderr ?? error).slice(0, 600) });
    return results;
  }

  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const rawPublic = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    PORT: String(port),
    TELNYX_API_KEY: 'KEY_e2e_test',
    TELNYX_PUBLIC_KEY: rawPublic,
    SALES_NUMBER: SALES,
    SUPPORT_NUMBER: SUPPORT,
    PUBLIC_BASE_URL: base,
  };
  const pkg = JSON.parse(execFileSync(process.execPath, ['-e', 'process.stdout.write(require("fs").readFileSync("package.json","utf8"))'], { cwd: dir }).toString());
  const entry = (pkg.main as string | undefined) ?? 'src/server.js';
  const child = spawn(process.execPath, [join(dir, entry)], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', (d) => (logs += d));
  child.stderr.on('data', (d) => (logs += d));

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

    const post = async (path: string, fields: Record<string, string>, signed = true) => {
      const body = new URLSearchParams(fields).toString();
      const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
      if (signed) {
        const timestamp = String(Math.floor(Date.now() / 1000));
        headers['telnyx-timestamp'] = timestamp;
        headers['telnyx-signature-ed25519'] = sign(null, Buffer.from(`${timestamp}|${body}`), privateKey).toString('base64');
      }
      const response = await fetch(`${base}${path}`, { method: 'POST', headers, body });
      return { status: response.status, text: await response.text() };
    };
    const call = { CallSid: 'v3:e2e', CallControlId: 'v3:e2e', AccountSid: 'acct', From: '+15557770000', To: '+15558880000', CallStatus: 'in-progress', Direction: 'inbound' };
    const expect = async (name: string, path: string, fields: Record<string, string>, test: (r: { status: number; text: string }) => boolean, signed = true) => {
      try {
        const response = await post(path, { ...call, ...fields }, signed);
        const ok = test(response);
        results.push({ name, ok, detail: ok ? undefined : `HTTP ${response.status}: ${response.text.slice(0, 400)}` });
      } catch (error) {
        results.push({ name, ok: false, detail: (error as Error).message });
      }
    };
    const xml = (r: { status: number; text: string }) => r.status === 200 && /<Response[\s>]/.test(r.text);

    await expect('unsigned webhook is rejected', '/voice/incoming', {}, (r) => r.status >= 400 && r.status < 500, false);
    await expect('menu offers a Gather', '/voice/incoming', {}, (r) => xml(r) && /<Gather[\s>]/.test(r.text));
    await expect('pressing 1 dials sales', '/voice/menu', { Digits: '1' }, (r) => xml(r) && /<Dial[\s>]/.test(r.text) && r.text.includes(SALES));
    await expect('saying support dials support', '/voice/menu', { SpeechResult: 'Support please', Confidence: '0.9' }, (r) => xml(r) && /<Dial[\s>]/.test(r.text) && r.text.includes(SUPPORT));
    await expect('no answer goes to voicemail', '/voice/voicemail', { DialCallStatus: 'no-answer' }, (r) => xml(r) && /<Record[\s>]/.test(r.text));
    await expect('answered call hangs up after the dial', '/voice/voicemail', { DialCallStatus: 'completed' }, (r) => xml(r) && /<Hangup\s*\/?>/.test(r.text));
    await expect('recording callback is accepted', '/voice/recording-ready', { RecordingSid: 'rec', RecordingUrl: 'https://example.com/r.mp3', RecordingDuration: '12' }, (r) => r.status >= 200 && r.status < 300);
  } finally {
    child.kill();
  }
  return results;
}
