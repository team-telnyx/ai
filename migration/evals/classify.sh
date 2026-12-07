#!/usr/bin/env bash
# Runs a coding agent through the classify step on one fixture app and saves
# its flows.json as an eval candidate.
#
# Usage: evals/classify.sh <fixture> [label]
#   AGENT_CMD   command that reads a prompt on stdin and runs in the current
#               directory (default: Claude Code in print mode, limited to file
#               tools).
#
# The agent only sees a temporary copy of the fixture's app/ folder, never the
# expected answers.
set -euo pipefail

fixture=${1:?usage: evals/classify.sh <fixture> [label]}
label=${2:-claude}
here=$(cd "$(dirname "$0")" && pwd)
pkg=$(dirname "$here")
agent_cmd=${AGENT_CMD:-"claude -p --allowedTools Read,Glob,Grep,Write"}

[ -d "$here/fixtures/$fixture/app" ] || { echo "No fixture named $fixture" >&2; exit 1; }
[ -f "$pkg/dist/cli.js" ] || (cd "$pkg" && npm run build >/dev/null)

work=$(mktemp -d "${TMPDIR:-/tmp}/telnyx-migrate-eval-XXXXXX")
trap 'rm -rf "$work"' EXIT
cp -R "$here/fixtures/$fixture/app/." "$work/"

node "$pkg/bin/telnyx-migrate.mjs" scan --root "$work" >/dev/null
(cd "$work" && echo "Follow the instructions in telnyx-migration/CLASSIFY_PROMPT.md exactly. Write telnyx-migration/flows.json. Do not modify any other file." | $agent_cmd)

[ -f "$work/telnyx-migration/flows.json" ] || { echo "The agent did not write flows.json." >&2; exit 1; }
if ! node "$pkg/bin/telnyx-migrate.mjs" plan --root "$work" >/dev/null; then
  echo "Agent output failed validation; saving it anyway for inspection." >&2
fi
mkdir -p "$here/.out/candidates/$fixture"
cp "$work/telnyx-migration/flows.json" "$here/.out/candidates/$fixture/$label.json"
echo "Saved evals/.out/candidates/$fixture/$label.json"
