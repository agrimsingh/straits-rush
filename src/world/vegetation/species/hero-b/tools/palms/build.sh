#!/bin/sh
# Rebuild the palm assets: sh src/world/vegetation/species/hero-b/tools/palms/build.sh [tex|mesh]
# Needs python3 with numpy, scipy and pillow (override with PYTHON=...), basisu and dwebp.
set -e
T=src/world/vegetation/species/hero-b/tools/palms
A=public/__cursor/assets/vegetation
if [ "$1" != mesh ]; then
  ${PYTHON:-python3} $T/atlas.py .cache/hero-b/palm $A/atlas/hero-b
  node scripts/headless.mjs src/world/vegetation/runtime/tools/ktx2.ts --only=hero-b/palms --family
fi
[ "$1" = tex ] || node scripts/headless.mjs $T/build.ts $A
