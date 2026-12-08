/**
 * Package `postinstall` entry. Plain JavaScript, run with plain `node`.
 *
 * In the published package this runs the compiled dist/postinstall.js, which
 * downloads and verifies the bundled Telnyx CLI (see scripts/postinstall.ts).
 *
 * In a repository checkout, `npm ci` runs postinstall before anything has been
 * built, so dist/ does not exist yet. There, run the TypeScript source through
 * the tsx devDependency instead.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const compiled = join(root, "dist", "postinstall.js");

if (existsSync(compiled)) {
  await import(pathToFileURL(compiled).href);
} else {
  const result = spawnSync(process.execPath, ["--import", "tsx", join(root, "scripts", "postinstall.ts")], {
    cwd: root,
    stdio: "inherit",
  });
  if (result.error) {
    console.error(`postinstall: could not run scripts/postinstall.ts — ${result.error.message}`);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}
