#!/usr/bin/env node
/**
 * telnyx-agent launcher.
 *
 * This plain-JS launcher is the package `bin`. It exists so the executable
 * shebang is a portable single-argument `#!/usr/bin/env node`, which works on
 * Linux, macOS, and Windows. (An older entrypoint used `#!/usr/bin/env npx tsx`,
 * a multi-argument shebang that Linux `env` rejects without `-S`.)
 *
 * It runs the compiled CLI in dist/telnyx-agent.js in this process with plain
 * `node`: no TypeScript runtime, no `npx`, no child process. dist/ is built
 * from bin/telnyx-agent.ts and src/ by scripts/build.mjs on `npm pack`.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const entrypoint = join(dirname(fileURLToPath(import.meta.url)), "..", "dist", "telnyx-agent.js");

if (!existsSync(entrypoint)) {
  console.error(
    "telnyx-agent: the compiled CLI (dist/telnyx-agent.js) is missing. " +
      "Reinstall the package (npm i -g @telnyx/agent-cli), or run `npm run build` in a source checkout.",
  );
  process.exit(1);
}

// Map stack traces in the compiled bundle back to the src/*.ts file and line.
process.setSourceMapsEnabled?.(true);

await import(pathToFileURL(entrypoint).href);
