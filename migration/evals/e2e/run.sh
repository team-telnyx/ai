#!/usr/bin/env bash
# End-to-end eval: does following AGENT_PROMPT.md produce working Telnyx code?
#
# Usage: evals/e2e/run.sh <fixture> [workdir]
#   1. copies the fixture app to workdir (default: a temp dir), writes the
#      golden flows.json and runs plan, so only the migration step is tested;
#   2. runs AGENT_CMD (default: Claude Code in print mode) with the migration
#      instruction on stdin, unattended;
#   3. runs evals/e2e/check.ts, which re-scans, installs and starts the app,
#      and replays signed Telnyx webhooks against it.
# Set SKIP_AGENT=1 to only prepare (for running the agent some other way).
set -euo pipefail
fixture=${1:?usage: evals/e2e/run.sh <fixture> [workdir]}
here=$(cd "$(dirname "$0")" && pwd)
pkg=$(cd "$here/../.." && pwd)
work=${2:-$(mktemp -d "${TMPDIR:-/tmp}/telnyx-migrate-e2e-XXXXXX")}
agent_cmd=${AGENT_CMD:-"claude -p --permission-mode acceptEdits --allowedTools Read,Glob,Grep,Write,Edit"}

[ -d "$pkg/evals/fixtures/$fixture/app" ] || { echo "No fixture named $fixture" >&2; exit 1; }
[ -f "$pkg/dist/cli.js" ] || (cd "$pkg" && npm run build >/dev/null)
mkdir -p "$work"
cp -R "$pkg/evals/fixtures/$fixture/app/." "$work/"
node "$pkg/bin/telnyx-migrate.mjs" scan --root "$work" --no-color >/dev/null
node -e 'const e=require(process.argv[1]);require("fs").writeFileSync(process.argv[2],JSON.stringify(e.flows,null,2))' \
  "$pkg/evals/fixtures/$fixture/expected.json" "$work/telnyx-migration/flows.json"
node "$pkg/bin/telnyx-migrate.mjs" plan --root "$work" --no-color >/dev/null
echo "Prepared $work"

if [ -z "${SKIP_AGENT:-}" ]; then
  (cd "$work" && cat "$here/INSTRUCTION.md" | $agent_cmd)
  npx --prefix "$pkg" tsx "$here/check.ts" "$fixture" "$work"
fi
