#!/bin/sh
# Rebuilds the trees of Straits View. Needs python3 with numpy and scipy.
# Usage from the repo root: sh src/world/vegetation/park-b/tools/make.sh [preset]
set -e
T=src/world/vegetation/park-b/tools
A=${OUT:-public/__cursor/assets/vegetation}
C=.cache/hero-parkb
rm -rf $C
${PYTHON:-python3} $T/bake.py $C/work ${1:-base}
node tools/eval/lib/node.mjs $T/pack.ts $C/work $C/bundle
node scripts/assets/pack.mjs create $C/bundle $A/hero-parkb.pack.bin --mount=none --mode=whole
