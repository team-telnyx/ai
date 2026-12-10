import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const plugin = 'providers/claude/plugins/telnyx-ai';
const guide = read('guides/meeting-bot.md');
const section = guide.split('### Anam avatar REST create')[1].split('Responses echo')[0];
const block = [...section.matchAll(/```bash\n([\s\S]*?)```/g)][0]?.[1];
assert.ok(block, 'Anam request example must remain testable');
// Test the JSON builder alone and the complete example with a shell-function
// transport mock. Neither path executes real curl or receives real credentials.
const builder = block.slice(block.indexOf('jq -')).split('| {')[0].split('| curl ')[0];
assert.match(builder, /^jq -(?:c)?n /);
assert.ok(!/curl|\$\(|`/.test(builder));
function build(extra = {}, fullExample = false, trace = false) {
  const script = fullExample
    ? `curl() {
        echo synthetic-http-called >&2
        printf 'arg:%s\\n' "$@" >&2
        header_found=0
        for arg in "$@"; do
          case "$arg" in
            @/dev/fd/*)
              IFS= read -r header < "\${arg#@}" || return 1
              [ "$header" = 'Authorization: Bearer synthetic-telnyx-auth' ] || return 1
              header_found=1
              ;;
          esac
        done
        [ "$header_found" = 1 ] || return 1
        cat
      };\n` + block : builder;
  return spawnSync('/bin/bash', [trace ? '-xc' : '-c', script], {
    encoding: 'utf8',
    env: { PATH: '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin',
      ANAM_API_KEY: 'synthetic-unrelated-anam',
      OPENAI_API_KEY: 'synthetic-unrelated-openai',
      TELNYX_API_KEY: 'synthetic-telnyx-auth', ...extra },
  });
}

test('manifest declares privacy policy directly', () => {
  assert.equal(JSON.parse(read(`${plugin}/.claude-plugin/plugin.json`)).privacyPolicyUrl,
    'https://telnyx.com/privacy-policy');
});
test('README discloses the optional third-party credential recipient', () => {
  const text = read(`${plugin}/README.md`);
  assert.match(text, /TELNYX_MEETING_BOT_ANAM_API_KEY/);
  assert.match(text, /Telnyx receives this Anam key/);
});
for (const prefix of ['skills', `${plugin}/skills`, 'providers/cursor/plugin/skills']) {
  test(`${prefix}: avatar instructions name the opt-in credential`, () => {
    assert.match(read(`${prefix}/telnyx-meeting-bot/SKILL.md`), /TELNYX_MEETING_BOT_ANAM_API_KEY/);
  });
}
test('request JSON uses only the explicitly delegated Anam key', () => {
  const result = build({ TELNYX_MEETING_BOT_ANAM_API_KEY: 'synthetic-delegated-key' });
  assert.equal(result.status, 0, result.stderr);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.avatar.api_key, 'synthetic-delegated-key');
  assert.doesNotMatch(result.stdout, /synthetic-unrelated|synthetic-telnyx-auth/);
});
for (const value of [undefined, '']) {
  test(`missing or empty delegated credential fails closed (${String(value)})`, () => {
    const result = build(value === undefined ? {} : { TELNYX_MEETING_BOT_ANAM_API_KEY: value });
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout.trim(), '');
    assert.doesNotMatch(result.stderr, /synthetic-/);
  });
  test(`full example makes no HTTP call without a dedicated key (${String(value)})`, () => {
    const result = build(value === undefined ? {} : { TELNYX_MEETING_BOT_ANAM_API_KEY: value }, true);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout.trim(), '');
    assert.doesNotMatch(result.stderr, /synthetic-http-called|synthetic-unrelated/);
  });
}
test('full example passes escaped synthetic credential intact to the mocked transport', () => {
  const key = 'synthetic-"quote\\slash\nnewline';
  const result = build({ TELNYX_MEETING_BOT_ANAM_API_KEY: key }, true);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).avatar.api_key, key);
  assert.match(result.stderr, /synthetic-http-called/);
  assert.doesNotMatch(result.stdout, /synthetic-unrelated|synthetic-telnyx-auth/);
  const args = result.stderr.split('\n').filter(line => line.startsWith('arg:')).map(line => line.slice(4));
  assert.equal(args[0], '-q');
  assert.deepEqual(args.filter(arg => /^https?:/.test(arg)), ['https://api.telnyx.com/v2/meeting_sessions']);
  assert.ok(args.includes('@-'));
  assert.ok(!args.includes('-L') && !args.includes('--location'));
  assert.doesNotMatch(args.join('\n'), /synthetic-/);
});
test('an inherited tracing shell cannot log either synthetic credential', () => {
  const result = build({ TELNYX_MEETING_BOT_ANAM_API_KEY: 'synthetic-delegated-key' }, true, true);
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stderr, /synthetic-delegated-key|synthetic-telnyx-auth|synthetic-unrelated/);
});
for (const value of [undefined, '']) {
  test(`missing Telnyx authentication prevents delegated-key transmission (${String(value)})`, () => {
    const result = build({ TELNYX_API_KEY: value, TELNYX_MEETING_BOT_ANAM_API_KEY: 'synthetic-delegated-key' }, true);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout.trim(), '');
    assert.doesNotMatch(result.stderr, /synthetic-http-called|synthetic-delegated-key/);
  });
}
