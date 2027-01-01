#!/bin/sh
# Rebuild every hero asset: sh src/world/vegetation/species/hero-b/tools/build.sh [tex|mesh]
# Needs python3 with numpy, scipy and pillow (override with PYTHON=...), Chrome, basisu and dwebp.
set -e
T=src/world/vegetation/species/hero-b/tools
A=public/__cursor/assets/vegetation
PY=${PYTHON:-python3}
if [ "$1" != mesh ]; then
  $PY $T/sources.py .cache/hero-b $A/atlas/hero-b
  node $T/bake.mjs .cache/hero-b/gbuf
  $PY $T/pack_atlas.py .cache/hero-b/gbuf $A/atlas/hero-b
  node $T/bake.mjs .cache/hero-b/gbuf-far far
  $PY $T/pack_atlas.py .cache/hero-b/gbuf-far $A/atlas/hero-b far
  node scripts/headless.mjs src/world/vegetation/runtime/tools/ktx2.ts --only=hero-b --family
fi
[ "$1" = tex ] || node scripts/headless.mjs $T/build.ts $A
