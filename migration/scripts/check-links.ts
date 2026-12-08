/**
 * Checks every http(s) URL cited in the knowledge base and lists the ones that
 * no longer resolve. Run periodically (it needs network access, so it is not
 * part of CI): npm run check:links [-- --json]
 *
 * Some vendor sites block automated requests (403/429) or need a browser; those
 * are reported separately as "unverified" rather than broken.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'knowledge');
const URL_RE = /https?:\/\/[^\s"'`<>)\]]+/g;

const cited = new Map<string, Set<string>>();
const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(ya?ml|md)$/.test(name)) {
      const text = readFileSync(path, 'utf8');
      for (const found of text.matchAll(URL_RE)) {
        // "https://host/docs/<path>.yaml" is a pattern, not a page.
        if (text[found.index! + found[0].length] === '<') continue;
        const url = found[0].replace(/[.,;:]+$/, '');
        if (/[{}$]|@|example\.com|localhost|127\.0\.0\.1|your[-_]?(app|domain|server)/i.test(url)) continue;
        // API endpoints quoted as examples answer 4xx without credentials; only documentation is checked.
        if (/^https?:\/\/(api[-.]|rest\.|messaging\.|verification\.|phlorunner\.|messages-sandbox\.)/i.test(url) || /\/v\d+(\/|$)/.test(new URL(url).pathname) && !/developers\.|docs\.|\/docs\//.test(url)) continue;
        (cited.get(url) ?? cited.set(url, new Set()).get(url)!).add(relative(root, path));
      }
    }
  }
};
walk(root);

const urls = [...cited.keys()].sort();
const broken: { url: string; status: string; files: string[] }[] = [];
const unverified: { url: string; status: string }[] = [];
let next = 0;
async function worker() {
  while (next < urls.length) {
    const url = urls[next++];
    let status = '';
    for (const method of ['HEAD', 'GET']) {
      try {
        const response = await fetch(url, { method, redirect: 'follow', signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'telnyx-migrate-link-check' } });
        status = String(response.status);
        if (response.ok) break;
      } catch (error) {
        status = (error as Error).name === 'TimeoutError' ? 'timeout' : 'error';
      }
    }
    if (/^2/.test(status)) continue;
    if (['401', '403', '405', '429', 'timeout'].includes(status)) unverified.push({ url, status });
    else broken.push({ url, status, files: [...cited.get(url)!].sort() });
  }
}
await Promise.all(Array.from({ length: 16 }, worker));

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ checked: urls.length, broken, unverified }, null, 2));
} else {
  console.log(`Checked ${urls.length} URLs: ${broken.length} broken, ${unverified.length} could not be verified (blocked or timed out).`);
  for (const b of broken.sort((a, z) => a.url.localeCompare(z.url))) console.log(`  ${b.status}  ${b.url}\n        in ${b.files.join(', ')}`);
}
process.exitCode = broken.length > 0 ? 1 : 0;
