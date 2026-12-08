/**
 * Compile the CLI and the postinstall script to plain JavaScript in dist/.
 *
 * Runs on `npm ci` / `npm install` in a checkout, `npm pack` and `npm publish`
 * (prepare), and before `npm test`. The published package needs no TypeScript
 * runtime: the bin and the postinstall run with plain `node`.
 *
 * One ESM bundle per entry point, with npm dependencies (ethers) left external.
 * Both bundles sit one level below the package root, the same depth as src/
 * and scripts/, so the `../vendor` and `../package.json` paths the sources
 * build from `import.meta.url` resolve to the same files after bundling.
 *
 * Source maps are linked without embedded sources (to keep the package small);
 * the launcher enables them, so stack traces name the original src/*.ts file
 * and line.
 */
import { build } from "esbuild";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outdir = join(root, "dist");

rmSync(outdir, { recursive: true, force: true });

await build({
  absWorkingDir: root,
  entryPoints: {
    "telnyx-agent": "bin/telnyx-agent.ts",
    postinstall: "scripts/postinstall.ts",
  },
  outdir,
  bundle: true,
  // The two bundles share no chunks: each stands alone.
  splitting: false,
  packages: "external",
  platform: "node",
  format: "esm",
  // Keep in step with engines.node in package.json.
  target: "node18",
  sourcemap: "linked",
  sourcesContent: false,
  logLevel: "warning",
});
