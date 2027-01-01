#!/bin/sh
# Rebuilds every hero-a asset. Needs python3 with numpy, scipy, pillow; Chrome; basisu for KTX2.
# Usage from the repo root: sh src/world/vegetation/species/hero-a/tools/make.sh
set -e
T=src/world/vegetation/species/hero-a/tools
A=public/__cursor/assets/vegetation/atlas/hero-a
C=.cache/hero
PY=${PYTHON:-python3}
$PY $T/leaves.py $C/scans $C/leaves
node $T/bake.mjs $C/bake
$PY $T/pack.py $C/bake/spreading $A
$PY $T/pack.py $C/bake/fine $A
$PY $T/pack.py $C/bake/grove $A
$PY $T/pack.py $C/bake/tufts $A
$PY $T/bark.py $C/scans $A
node scripts/headless.mjs $T/build.ts
node scripts/headless.mjs src/world/vegetation/runtime/tools/ktx2.ts --only=hero-a --family
