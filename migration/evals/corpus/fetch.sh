#!/usr/bin/env bash
# Clones every repo in evals/corpus/corpus.json at its pinned commit into
# evals/.corpus/<id> (or $CORPUS_DIR). Repos are third-party code: they are
# read by the scanner only and never committed here.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
dir=${CORPUS_DIR:-"$here/../.corpus"}
mkdir -p "$dir"
node -e 'for (const r of require(process.argv[1])) console.log(`${r.id} ${r.url} ${r.commit}`)' "$here/corpus.json" |
while read -r id url commit; do
  target="$dir/$id"
  if [ -d "$target/.git" ] && [ "$(git -C "$target" rev-parse HEAD)" = "$commit" ]; then
    echo "ok      $id"; continue
  fi
  rm -rf "$target" && mkdir -p "$target"
  git -C "$target" init -q
  git -C "$target" remote add origin "$url"
  if git -C "$target" fetch -q --depth 1 origin "$commit" && git -C "$target" checkout -q FETCH_HEAD; then
    echo "fetched $id"
  else
    echo "FAILED  $id" >&2
  fi
done
