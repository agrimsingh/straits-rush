#!/bin/sh
# Rebuild the diner pack: tools/characters/it/dinefit/build.sh SHEETS WORK [OUT.pack.bin]
# Needs numpy, scipy, opencv-python-headless, pillow and macOS (Apple Vision).
set -e
PY=${PYTHON:-python3}; HERE=tools/characters/it/dinefit; SHEETS=$1; WORK=$2
OUT=${3:-public/__cursor/assets/characters/it-dinefit/dinefit3.pack.bin}
mkdir -p "$WORK"
export RAST="$WORK/rast.so"
cc -O3 -shared -o "$RAST" $HERE/rast.c
swiftc -O $HERE/marks.swift -o "$WORK/marks"
$PY $HERE/prep.py "$SHEETS" "$WORK" "$WORK/marks"
$PY $HERE/bake.py "$WORK" $HERE/cast.json "$WORK/set" --food "$SHEETS"
node scripts/headless.mjs $HERE/harvest.ts "$WORK/geo" sw-boat-quay-mid,sw-boat-quay-south,sw-riverwalk
$PY $HERE/seats.py "$WORK/geo" "$WORK/seats.json"
$PY $HERE/terraces.py "$WORK/seats.json" "$WORK/set"
node scripts/headless.mjs $HERE/halls.ts "$WORK/set"
node $HERE/pack.mjs "$WORK/set" "$OUT"
