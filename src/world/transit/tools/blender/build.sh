#!/usr/bin/env bash
# Rebuilds one baked hall. Run from the repository root. HALL picks the hall (default b2).
#   [HALL=b3] src/world/transit/tools/blender/build.sh [workDir] [outDir]
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
T=src/world/transit/tools/blender
H=${HALL:-b2}
D=bayfront; [ "$H" = b2 ] || D=bayfront-$H
W=${1:-.cache/$D-bake}
O=${2:-public/__cursor/assets/transit/$D}
PY=${PYTHON:-python3}
mkdir -p "$W" "$O"
node tools/eval/lib/node.mjs $T/export-layout.ts "$W" "$H"
"$PY" $T/textures.py "$W/tex"
"${BLENDER:-blender}" -b --factory-startup --python-exit-code 1 -P $T/bake.py -- "$W" --size "${SIZE:-2048}" --samples "${SAMPLES:-96}"
"$PY" $T/pack.py "$W" "$O"
node scripts/assets/compress.mjs "$W/hall.raw.glb" "$O/hall.glb"
