#!/usr/bin/env bash
# Prepares a real public repo from the corpus for an agent-driven migration:
# copies the pinned clone, writes a classified flows.json (from a saved
# candidate, e.g. evals/.out/corpus-candidates/<id>/<label>.json), runs plan,
# and commits a baseline so the migration diff can be reviewed.
#
# Usage: evals/real/prepare.sh <corpus-id> <candidate-label> <workdir>
# Then: have a coding agent follow <workdir>/telnyx-migration/AGENT_PROMPT.md
# (instruction: evals/e2e/INSTRUCTION.md), and review `git -C <workdir> diff`.
# Nothing here runs the repo's code; checks are static (scan for leftovers,
# parse) plus an independent review of the diff against the SDKs and docs.
set -euo pipefail
id=${1:?usage: prepare.sh <corpus-id> <candidate-label> <workdir>}
label=${2:?candidate label}
work=${3:?workdir}
here=$(cd "$(dirname "$0")" && pwd)
pkg=$(cd "$here/../.." && pwd)
src=${CORPUS_DIR:-"$pkg/evals/.corpus"}/$id
candidate="$pkg/evals/.out/corpus-candidates/$id/$label.json"
[ -d "$src" ] || { echo "No clone at $src (run evals/corpus/fetch.sh)" >&2; exit 1; }
[ -f "$candidate" ] || { echo "No candidate at $candidate" >&2; exit 1; }
rm -rf "$work" && mkdir -p "$work"
rsync -a --exclude .git "$src/" "$work/"
node "$pkg/bin/telnyx-migrate.mjs" scan --root "$work" --no-color >/dev/null
cp "$candidate" "$work/telnyx-migration/flows.json"
node "$pkg/bin/telnyx-migrate.mjs" plan --root "$work" --no-color
git -C "$work" init -q && git -C "$work" add -A && git -C "$work" -c user.email=eval@local -c user.name=eval commit -q -m baseline
echo "Prepared $work"
