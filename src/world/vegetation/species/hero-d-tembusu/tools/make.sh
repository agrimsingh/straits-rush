#!/bin/sh
# Rebuilds every hero-d-tembusu asset. Needs Blender 5, python3 with numpy, scipy and pillow, and basisu 2.
# Usage from the repo root: sh src/world/vegetation/species/hero-d-tembusu/tools/make.sh
set -e
T=src/world/vegetation/species/hero-d-tembusu/tools
A=public/__cursor/assets/vegetation/atlas/hero-d-tembusu
C=.cache/hero-d-tembusu
PY=${PYTHON:-python3}
BL="${BLENDER:-blender} -b --factory-startup --python-exit-code 1 -P"
$PY $T/scans.py $C $A
$BL $T/bake.py -- $C
$PY $T/atlas.py $C $A
for v in 0 1; do $BL $T/build.py -- $C $v; done
node tools/eval/lib/node.mjs $T/pack.ts $C
node tools/eval/lib/node.mjs src/world/vegetation/runtime/tools/ktx2.ts --only=hero-d-tembusu --family
