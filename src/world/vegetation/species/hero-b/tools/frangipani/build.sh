#!/bin/sh
# Rebuild the frangipani assets: sh src/world/vegetation/species/hero-b/tools/frangipani/build.sh [tex|mesh]
# Needs python3 with numpy, scipy and pillow (override with PYTHON=...), basisu and dwebp.
set -e
T=src/world/vegetation/species/hero-b/tools/frangipani
A=public/__cursor/assets/vegetation
if [ "$1" != mesh ]; then
  ${PYTHON:-python3} $T/atlas.py .cache/hero-b/frangipani $A/atlas/hero-b
  node scripts/headless.mjs src/world/vegetation/runtime/tools/ktx2.ts --only=hero-b/frangipani,hero-b/frangibark --family
fi
[ "$1" = tex ] || node scripts/headless.mjs $T/build.ts $A
