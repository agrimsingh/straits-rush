#!/bin/bash
# build.sh WORK [PY] [URL]: rebuilds the market pack. Needs numpy, scipy, pillow and opencv, and a dev server for the probe.
set -e
W=$1; PY=${2:-python3}; URL=${3:-http://127.0.0.1:5173}; T=tools/characters/it/market
C=${CHARACTERS:-.cache/studio/internal/characters}
mkdir -p "$W/pack"
[ -f "$W/joints.json" ] || cp "$C/sources/it-market/joints.json" "$W/joints.json"
$PY $T/cast.py "$W/cast" --gather
$PY tools/characters/it/pedfit/bake.py "$W/cast" "$W/pack" --tris 3200,1100,320 --tpm 170 --poses "$W/joints.json" --cache "$W/fit"
[ -f "$W/probe/laupasat.bin" ] || node $T/probe.mjs --out "$W/probe" --url "$URL"
node scripts/headless.mjs $T/carts.ts "$W/carts.json"
$PY $T/layout.py "$W/probe" "$W/carts.json" "$W/pack"
node scripts/assets/pack.mjs create "$W/pack" public/__cursor/assets/characters/market.pack.bin --mount=none --mode=whole
node scripts/assets/index.mjs
