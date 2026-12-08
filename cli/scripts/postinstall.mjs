/**
 * Package `postinstall` entry. Plain JavaScript, run with plain `node`.
 *
 * In the published package this runs the compiled dist/postinstall.js, which
 * downloads and verifies the bundled Telnyx CLI (see scripts/postinstall.ts).
 * Its exit code (1 only on an integrity failure) is kept.
 *
 * In a repository checkout, `npm ci` runs postinstall before `prepare` has
 * built dist/. There, run the TypeScript source through the tsx devDependency.
 *
 * If neither is available (dist/ missing and no tsx, e.g. a checkout installed
 * with --omit=dev), warn and exit 0: a missing download must not fail the
 * install. The CLI then falls back to `telnyx` on PATH.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const compiled = join(root, "dist", "postinstall.js");
const source = join(root, "scripts", "postinstall.ts");

function tsxAvailable() {
  try {
    createRequire(import.meta.url).resolve("tsx");
    return true;
  } catch {
    return false;
  }
}

if (existsSync(compiled)) {
  await import(pathToFileURL(compiled).href);
} else if (existsSync(source) && tsxAvailable()) {
  const result = spawnSync(process.execPath, ["--import", "tsx", source], { cwd: root, stdio: "inherit" });
  if (result.error) {
    console.warn(`⚠ Skipped the telnyx CLI download: could not run scripts/postinstall.ts (${result.error.message}).`);
  } else {
    process.exitCode = result.status ?? 0;
  }
} else {
  console.warn(
    "⚠ Skipped the telnyx CLI download: dist/postinstall.js is missing. Run `npm run build:dist` and `npm rebuild`, or put telnyx on PATH.",
  );
}
