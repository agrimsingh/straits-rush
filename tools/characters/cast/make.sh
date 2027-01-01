#!/bin/sh
# Build the cast in parallel and write the manifest. Usage: [QUICK=1] [BODIES=1] [JOBS=4] tools/characters/cast/make.sh [id ...]
set -e
cd "$(dirname "$0")/../../.."
OUT=${OUT:-public/__cursor/assets/characters/cast}
IDS=${*:-$(sed -n "s/^    '\([a-z_0-9]*\)': dict(/\\1/p" tools/characters/cast/cast.py)}
mkdir -p "$OUT" out/cast-logs
FLAG=; [ -n "$QUICK" ] && FLAG=--quick; [ -n "$BODIES" ] && FLAG="$FLAG --bodies"
echo $IDS | tr ' ' '\n' | xargs -P "${JOBS:-4}" -I{} sh -c "blender -b --python-exit-code 1 --python tools/characters/cast/build.py -- {} --out '$OUT' $FLAG > out/cast-logs/{}.log 2>&1 || true"
for id in $IDS; do echo "$id"; grep -E '^T.*(tris)|^.*Error' "out/cast-logs/$id.log" | tail -3; done
blender -b --python tools/characters/cast/manifest.py -- "$OUT" | grep '^T'
