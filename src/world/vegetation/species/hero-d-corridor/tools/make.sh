#!/bin/sh
# Rebuilds every hero-d-corridor asset. Needs Blender 5, python3 with numpy, scipy and pillow, and basisu 2.
# Usage from the repo root: sh src/world/vegetation/species/hero-d-corridor/tools/make.sh
set -e
T=src/world/vegetation/species/hero-d-corridor/tools
A=public/__cursor/assets/vegetation/atlas/hero-d-corridor
C=.cache/hero-d-corridor
PY=${PYTHON:-python3}
BL="${BLENDER:-blender} -b --factory-startup --python-exit-code 1 -P"
$PY $T/scans.py $C $A
$BL $T/bake.py -- $C
$PY $T/atlas.py $C $A
for s in hopea sterculia; do for v in 0 1; do $BL $T/build.py -- $C $s $v; done; done
node tools/eval/lib/node.mjs $T/pack.ts $C
node tools/eval/lib/node.mjs src/world/vegetation/runtime/tools/ktx2.ts --only=hero-d-corridor --family
