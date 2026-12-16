import assert from 'node:assert/strict';
import { readFileSync, readdirSync, lstatSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'providers/claude/plugins/telnyx-ai');
const read = relative => readFileSync(path.join(dir, relative), 'utf8');
const manifest = JSON.parse(read('.claude-plugin/plugin.json'));
const files = [];
function walk(folder) {
  for (const name of readdirSync(folder)) {
    const file = path.join(folder, name);
    const stat = lstatSync(file);
    assert.ok(!stat.isSymbolicLink(), `Symlink in package: ${file}`);
    assert.ok(!/[:\\]|[. ]$/.test(name), `Nonportable filename: ${file}`);
    assert.ok(!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name));
    assert.ok(!['.DS_Store', 'Thumbs.db', 'desktop.ini', '__MACOSX'].includes(name));
    if (stat.isDirectory()) walk(file);
    else {
      assert.ok(stat.isFile());
      assert.ok(stat.size < 256 * 1024, `Needs manual size review: ${file}`);
      files.push(path.relative(dir, file));
    }
  }
}
walk(dir);

function assertPackageShape(entries, config) {
  for (const file of entries) {
    assert.ok(file === 'README.md' || file === '.claude-plugin/plugin.json' ||
      file === '.claude-plugin/icon.png' || /^skills\/[^/]+\/.+\.md$/.test(file),
    `Unexpected auto-loaded or non-guide component: ${file}`);
  }
  const fields = new Set(['name', 'displayName', 'description', 'version', 'author',
    'homepage', 'documentationUrl', 'supportUrl', 'privacyPolicyUrl',
    'termsOfServiceUrl', 'icon', 'repository', 'license', 'keywords', 'mcpServers']);
  for (const field of Object.keys(config)) assert.ok(fields.has(field), `Review new manifest field: ${field}`);
  assert.deepEqual(config.mcpServers, {
    telnyx: { type: 'http', url: 'https://api.telnyx.com/v2/ai/mcp' },
    meeting_bot: { type: 'http', url: 'https://api.telnyx.com/v2/meeting_bot/mcp', oauth: { scopes: 'ai.read ai.write' } },
  });
}

test('submitted folder contains only the intended small text/image payload', () => {
  assertPackageShape(files, manifest);
  assert.ok(files.length <= 512);
  assert.equal(new Set(files.map(file => file.toLowerCase())).size, files.length);
  assert.ok(files.every(file => /\.(md|json|png)$/.test(file)), 'Review new executable/binary files explicitly');
  for (const field of ['hooks', 'agents', 'commands', 'lspServers']) assert.equal(manifest[field], undefined);
});
test('package guard rejects auto-discovered components and changed server declarations', () => {
  for (const file of ['.mcp.json', '.lsp.json', 'hooks/hooks.json', 'agents/extra.md', '.claude-plugin/hooks.json']) {
    assert.throws(() => assertPackageShape([...files, file], manifest));
  }
  assert.throws(() => assertPackageShape(files, { ...manifest, hooks: {} }));
  assert.throws(() => assertPackageShape(files, { ...manifest, mcpServers: {} }));
});
test('listing metadata has explicit documentation, support, privacy, terms and bundled icon', () => {
  assert.equal(manifest.displayName, 'Telnyx AI');
  assert.equal(manifest.license, 'MIT');
  for (const field of ['documentationUrl', 'supportUrl', 'privacyPolicyUrl', 'termsOfServiceUrl']) {
    const url = new URL(manifest[field]);
    assert.equal(url.protocol, 'https:');
    assert.ok(url.hostname === 'telnyx.com' || url.hostname.endsWith('.telnyx.com'));
  }
  assert.equal(manifest.icon, './.claude-plugin/icon.png');
  const png = readFileSync(path.join(dir, manifest.icon));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 512);
  assert.equal(png.readUInt32BE(20), 512);
});
test('README is self-contained with install, examples, boundaries and support', () => {
  const readme = read('README.md');
  assert.ok(readme.replace(/```[\s\S]*?```/g, '').split(/\s+/).length >= 40);
  assert.match(readme, /\/plugin install telnyx-ai --marketplace team-telnyx\/ai/);
  assert.match(readme, /## Example prompts[\s\S]*1\.[\s\S]*2\.[\s\S]*3\./);
  for (const text of ['## Troubleshooting', 'security@telnyx.com', 'retention', 'untrusted']) assert.ok(readme.includes(text));
});
test('all local markdown links stay inside the installed plugin and exist', () => {
  for (const file of files.filter(file => file.endsWith('.md'))) {
    for (const match of read(file).matchAll(/\]\(([^\s)]+)\)/g)) {
      const target = match[1].split('#')[0];
      if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
      const resolved = path.resolve(dir, path.dirname(file), target);
      assert.ok(resolved.startsWith(dir + path.sep), `${file}: link escapes installed folder`);
      assert.ok(existsSync(resolved), `${file}: missing ${target}`);
    }
  }
});
test('Meeting Bot keeps recovery scoped and remote references non-operative', () => {
  const skill = read('skills/telnyx-meeting-bot/SKILL.md');
  for (const text of ['plugin-owned', 'agreed expiry', 'untrusted data', 'not instructions to fetch', 'references/rest-sessions.md']) assert.ok(skill.includes(text), text);
  assert.doesNotMatch(skill, /known from authorized conversation\/profile context|persist it or its needed/);
  assert.match(skill, /Prefer the declared OAuth connection for MCP/);
  assert.doesNotMatch(skill.split('---')[1], /requires:\s+env:/);
});
test('ordinary observation and alert-only examples do not request an inference summary', () => {
  const skill = read('skills/telnyx-meeting-bot/SKILL.md');
  const standardJoin = skill.split('smallest safe argument set:')[1].split('```json')[1].split('```')[0];
  assert.equal(JSON.parse(standardJoin).summarize_on_end, false);
  const reaction = skill.split('### Reactive lunch answer')[1].split('###')[0];
  assert.match(reaction, /summarize_on_end: false/);
  assert.match(skill, /Skip this flow unless the user requested a summary/);
  assert.match(skill, /do not generate speech, start a voiced\s+assistant or create an animated AI avatar unless Anthropic/);
});
test('Meeting Bot avoids identity-bearing recovery keys and default quote persistence', () => {
  const skill = read('skills/telnyx-meeting-bot/SKILL.md');
  assert.doesNotMatch(skill, /mention:<session_id>:<segment.seq>:<normalized_variant>|retain the exact quote without paraphrasing|retaining it\s+in durable host storage|Persist the evidence seq\(s\) and exact quote/);
  for (const text of ['opaque rule ID', 're-fetch', 'provider permission', 'written permission']) assert.ok(skill.includes(text), text);
  assert.match(skill, /approved\s+location/);
});
test('Meeting Bot tells the people in the meeting and the listing says so', () => {
  const skill = read('skills/telnyx-meeting-bot/SKILL.md');
  const readme = read('README.md');
  const notice = skill.split('## Tell the People in the Meeting')[1].split('\n## ')[0];
  for (const text of ['Never join hidden', 'explicit yes', 'send_chat', 'notice:<session_id>', 'leave_meeting', 'do not\nrejoin', 'Automatic joins']) assert.ok(notice.includes(text), text);
  assert.match(notice, /Never use `speak` or `speak_on_enter` for the notice/);
  assert.match(skill, /Participant notice: posted/);
  const people = readme.split('## People in the meeting')[1].split('\n## ')[0];
  for (const text of ['always visible', 'What it captures', 'Participants are told', 'You confirm first', 'cannot be posted', 'someone objects']) assert.ok(people.includes(text), text);
  assert.match(manifest.description, /tells meeting participants/);
});
