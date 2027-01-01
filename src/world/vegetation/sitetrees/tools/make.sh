#!/bin/sh
# Rebuilds the site trees. Needs python3 with numpy and scipy.
# Usage from the repo root: sh src/world/vegetation/sitetrees/tools/make.sh [preset]
set -e
T=src/world/vegetation/sitetrees/tools
A=${OUT:-public/__cursor/assets/vegetation}
C=.cache/hero-site
rm -rf $C
${PYTHON:-python3} $T/bake.py $C/work ${1:-base}
node tools/eval/lib/node.mjs $T/pack.ts $C/work $C/bundle
node scripts/assets/pack.mjs create $C/bundle $A/hero-site.pack.bin --mount=none --mode=whole
