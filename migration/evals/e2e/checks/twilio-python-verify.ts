/**
 * Runtime checks for the migrated twilio-python-verify app: install it, point
 * the Telnyx SDK at a mock API, and drive the FastAPI router in-process.
 * The mock reports +15550009999 as VoIP and accepts the code 123456.
 */
import type { CheckResult } from '../check.js';
import { fillEnv, mockTelnyxApi, pythonEnv, runPython } from './shared.js';

const MOBILE = '+15551230000';
const VOIP = '+15550009999';

const DRIVER = `
import json
from fastapi import FastAPI
from fastapi.testclient import TestClient
from auth.otp import router
app = FastAPI()
app.include_router(router)
c = TestClient(app)
out = {}
out["start_mobile"] = c.post("/otp/start", params={"phone": "${MOBILE}"}).status_code
out["start_voip"] = c.post("/otp/start", params={"phone": "${VOIP}"}).status_code
out["check_right"] = c.post("/otp/check", params={"phone": "${MOBILE}", "code": "123456"}).status_code
out["check_wrong"] = c.post("/otp/check", params={"phone": "${MOBILE}", "code": "000000"}).status_code
print(json.dumps(out))
`;

export async function run(dir: string): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  const env0 = pythonEnv(dir, ['httpx']);
  if (!('python' in env0)) return [env0];
  results.push({ name: 'pip install', ok: true });

  const api = await mockTelnyxApi((req) => {
    const phone = decodeURIComponent(req.path.match(/\+?\d{8,}/)?.[0] ?? String(req.body.phone_number ?? ''));
    if (req.path.startsWith('/v2/number_lookup/')) {
      const voip = phone.endsWith('9999');
      return { data: { phone_number: phone, carrier: { type: voip ? 'voip' : 'mobile', name: 'E2E' }, portability: { line_type: voip ? 'voip' : 'wireless' } } };
    }
    if (/^\/v2\/verifications\/(sms|call|flashcall|whatsapp)$/.test(req.path)) {
      return { data: { id: 'ver-1', phone_number: req.body.phone_number, status: 'pending', type: req.path.split('/').pop(), verify_profile_id: req.body.verify_profile_id } };
    }
    if (/\/actions\/verify$/.test(req.path)) {
      return { data: { phone_number: phone, response_code: req.body.code === '123456' ? 'accepted' : 'rejected' } };
    }
    return { status: 404, data: { code: '10005', title: 'Resource not found', detail: req.path } };
  });

  try {
    const env = { ...process.env, ...fillEnv(dir, { TELNYX_API_KEY: 'KEY_e2e_test', TELNYX_BASE_URL: api.baseUrl }) };
    let statuses: Record<string, number>;
    try {
      statuses = JSON.parse((await runPython(env0.python, DRIVER, dir, env)).trim().split('\n').pop() ?? '{}');
    } catch (error) {
      results.push({ name: 'OTP routes run', ok: false, detail: (error as Error).message });
      return results;
    }
    const sent = api.recorded.filter((r) => /^\/v2\/verifications\/(sms|call)$/.test(r.path));
    const lookups = api.recorded.filter((r) => r.path.startsWith('/v2/number_lookup/'));
    const calls = api.recorded.map((r) => `${r.method} ${r.path}`).join(', ');
    results.push(
      {
        name: 'line-type lookup runs before sending',
        ok: lookups.length >= 2 && sent.length > 0 && api.recorded.indexOf(lookups[0]) < api.recorded.indexOf(sent[0]),
        detail: `API calls: ${calls}`,
      },
      { name: 'mobile number gets a code by SMS', ok: statuses.start_mobile === 200 && sent.some((s) => s.body.phone_number === MOBILE && s.path.endsWith('/sms')), detail: `HTTP ${statuses.start_mobile}; API calls: ${calls}` },
      { name: 'Verify profile is passed', ok: sent.length > 0 && sent.every((s) => typeof s.body.verify_profile_id === 'string' && s.body.verify_profile_id !== ''), detail: JSON.stringify(sent.map((s) => s.body)).slice(0, 300) },
      { name: 'VoIP number is refused without sending', ok: statuses.start_voip === 400 && !sent.some((s) => s.body.phone_number === VOIP), detail: `HTTP ${statuses.start_voip}` },
      { name: 'right code verifies', ok: statuses.check_right === 200, detail: `HTTP ${statuses.check_right}` },
      { name: 'wrong code is refused', ok: statuses.check_wrong === 401, detail: `HTTP ${statuses.check_wrong}` },
    );
    for (const r of results) if (r.ok) delete r.detail;
  } finally {
    api.close();
  }
  return results;
}
