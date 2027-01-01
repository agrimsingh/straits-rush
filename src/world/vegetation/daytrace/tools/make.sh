#!/bin/sh
# Rebuilds the daytrace pack. Needs python3 with numpy, scipy and pillow, and a C compiler.
# Usage from the repo root: sh src/world/vegetation/daytrace/tools/make.sh
set -e
T=src/world/vegetation/daytrace/tools
A=public/__cursor/assets
C=.cache/daytrace
[ -f $C/export/scene.json ] || node tools/eval/lib/node.mjs $T/export.ts $C/export
[ -f $C/kit/kit.json ] || node scripts/assets/pack.mjs extract $A/lookdev/straitsview.pack.bin $C/kit
PYTHONDONTWRITEBYTECODE=1 ${PYTHON:-python3} $T/bake.py $C/export $C/kit $C/pack
node scripts/assets/pack.mjs create $C/pack ${OUT:-$A/vegetation/daytrace.pack.bin} --mount=none --mode=whole
