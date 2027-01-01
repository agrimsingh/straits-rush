#!/bin/sh
# Rebuilds the sea gutta trees of Upper Hokien Street. Needs the hero-b atlases from `npm run sync-assets`.
# Usage from the repo root: sh src/world/vegetation/hokien/tools/make.sh
set -e
A=${OUT:-public/__cursor/assets/vegetation}
C=.cache/hero-hokien
rm -rf $C
node tools/eval/lib/node.mjs src/world/vegetation/hokien/tools/build.ts $C/bundle
node scripts/assets/pack.mjs create $C/bundle $A/hero-hokien.pack.bin --mount=none --mode=whole
