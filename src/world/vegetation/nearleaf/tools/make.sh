#!/bin/sh
# Rebuilds the near-leaf spray atlas. Needs python3 with numpy, scipy, opencv and pillow.
# With KTX_ENCODER set to a folder where `npm i ktx2-encoder@0.6.0` ran, and `dwebp` on PATH, the atlas is
# compressed to KTX2, which takes a quarter of the texture memory. Without it the pack holds plain WebP.
# Usage from the repo root: sh src/world/vegetation/nearleaf/tools/make.sh
set -e
T=src/world/vegetation/nearleaf/tools
A=${OUT:-public/__cursor/assets/vegetation}
B=.cache/nearleaf
rm -rf $B; mkdir -p $B $A
${PYTHON:-python3} $T/sprays.py $B
if [ -n "$KTX_ENCODER" ]; then npm run -s headless -- $T/ktx.ts $B; fi
node scripts/assets/pack.mjs create $B $A/nearleaf.pack.bin --mount=none --mode=whole
