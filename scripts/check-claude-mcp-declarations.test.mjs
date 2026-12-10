import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginsRoot = path.join(root, 'providers/claude/plugins');
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

// Deliberately narrow: endpoint-shaped URLs, not REST APIs for managing MCP
// resources or links to MCP source files. This is not Anthropic's policy scan.
function undeclaredEndpoints(text, servers) {
  const declared = new Set(Object.values(servers).map(server => server.url));
  return [...new Set(text.match(/https?:\/\/[^\s<>"'`\)]+/g) ?? [])]
    .filter(url => /\/(?:mcp|sse)\/?(?:[?#].*)?$/.test(url))
    .filter(url => !declared.has(url));
}

async function markdownFiles(dir) {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) result.push(...await markdownFiles(file));
    else if (entry.name.endsWith('.md')) result.push(file);
  }
  return result;
}

test('rejects undeclared sibling servers, including same-host endpoints', () => {
  assert.deepEqual(undeclaredEndpoints('https://api.telnyx.com/v2/meeting_bot/mcp', {
    telnyx: { url: 'https://api.telnyx.com/v2/ai/mcp' },
  }), ['https://api.telnyx.com/v2/meeting_bot/mcp']);
});

test('accepts exact declared endpoints and does not confuse REST resource APIs with servers', () => {
  assert.deepEqual(undeclaredEndpoints([
    'https://api.telnyx.com/v2/ai/mcp',
    'https://api.telnyx.com/v2/ai/missions/{id}/mcp-servers',
    'https://github.com/team-telnyx/ai/blob/main/tools/mcp/server.ts',
  ].join('\n'), { telnyx: { url: 'https://api.telnyx.com/v2/ai/mcp' } }), []);
});

for (const entry of await readdir(pluginsRoot, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  test(`${entry.name}: packaged markdown endpoints match declared MCP servers`, async () => {
    const dir = path.join(pluginsRoot, entry.name);
    const manifest = await readJson(path.join(dir, '.claude-plugin/plugin.json'));
    for (const file of await markdownFiles(dir)) {
      assert.deepEqual(undeclaredEndpoints(await readFile(file, 'utf8'), manifest.mcpServers ?? {}), [],
        `${path.relative(root, file)} instructs use of an undeclared endpoint`);
    }
  });
}

test('Telnyx AI has its own README instead of inheriting the repository proxy installation guide', async () => {
  const dir = path.join(pluginsRoot, 'telnyx-ai');
  const readme = await readFile(path.join(dir, 'README.md'), 'utf8');
  assert.doesNotMatch(readme, /npx[^\n]*@telnyx\/mcp|claude\s+mcp\s+add/);
  assert.match(readme, /https:\/\/telnyx.com\/privacy-policy/);
  assert.match(readme, /meeting_bot/);
  const manifest = await readJson(path.join(dir, '.claude-plugin/plugin.json'));
  assert.deepEqual(manifest.mcpServers.telnyx, { type: 'http', url: 'https://api.telnyx.com/v2/ai/mcp' });
  assert.deepEqual(manifest.mcpServers.meeting_bot, { type: 'http', url: 'https://api.telnyx.com/v2/meeting_bot/mcp', oauth: { scopes: 'ai.read ai.write' } });
  for (const server of Object.values(manifest.mcpServers)) {
    assert.equal(server.type, 'http');
    assert.ok(server.url.startsWith('https://'));
    assert.equal(server.command, undefined);
    assert.equal(server.headers, undefined, 'No embedded credentials or forced API-key override');
  }
  const marketplace = await readJson(path.join(root, '.claude-plugin/marketplace.json'));
  assert.equal(marketplace.plugins.find(plugin => plugin.name === manifest.name).version, manifest.version);
});
