#!/bin/sh
# Rebuilds the site trees of Shenton Way. Needs the hero-b atlases from `npm run sync-assets`.
# Usage from the repo root: sh src/world/vegetation/sitetrees2/tools/make.sh
set -e
A=${OUT:-public/__cursor/assets/vegetation}
C=.cache/hero-site2
rm -rf $C
node tools/eval/lib/node.mjs src/world/vegetation/sitetrees2/tools/build.ts $C/bundle
node scripts/assets/pack.mjs create $C/bundle $A/hero-site2.pack.bin --mount=none --mode=whole
