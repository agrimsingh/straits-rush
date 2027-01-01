#!/bin/sh
# Copies an earlier relief spectator renderer beside the working one for A/B capture.
# tools/characters/refresh-perf/baseline.sh [ref]     Remove with: rm -rf src/characters/trial-base
set -e
ref=${1:-HEAD}
dst=src/characters/trial-base
rm -rf "$dst"; mkdir -p "$dst"
git archive "$ref" src/characters/trial | tar -x -C "$dst" --strip-components 3
# The solid bodies travel with the renderer they were built for.
if grep -q "'../../cast/volume'" "$dst/r2/crowd.ts"; then
  mkdir "$dst/cast"
  for f in volume.ts volume-data.ts volume-glsl.ts; do git show "$ref:src/characters/cast/$f" | sed "s#'\.\./\.\./#'../../../#; s#'\.\./trial/#'../#" > "$dst/cast/$f"; done
  sed -i.bak "s#'../../cast/volume'#'../cast/volume'#" "$dst/r2/crowd.ts" && rm "$dst/r2/crowd.ts.bak"
fi
find "$dst" -name '*.test.ts' -delete
ex=$(git rev-parse --git-path info/exclude)
grep -qx "$dst" "$ex" 2>/dev/null || echo "$dst" >> "$ex"
# Expose the tier distances so the harness can move them.
grep -q 'reach, fading' "$dst/r2/crowd.ts" || { sed -i.bak 's/on: true, version: 2,/on: true, reach, version: 2,/' "$dst/r2/crowd.ts" && rm "$dst/r2/crowd.ts.bak"; }
