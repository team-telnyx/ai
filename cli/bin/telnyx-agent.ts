/**
 * telnyx-agent — Agent-friendly CLI for Telnyx API v2.
 * Composite commands that reduce multi-step workflows to a single command.
 *
 * This module is the TypeScript entrypoint. scripts/build.mjs compiles it (with
 * src/) to dist/telnyx-agent.js, which bin/telnyx-agent.mjs (the package `bin`)
 * runs. It is not executed directly, so it intentionally carries no shebang.
 */

import { run } from "../src/index.ts";

run(process.argv.slice(2)).catch((err) => {
  console.error("Fatal:", err instanceof Error ? err.message : err);
  process.exit(1);
});
