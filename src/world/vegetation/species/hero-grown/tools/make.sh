#!/bin/sh
# Rebuilds every hero-grown asset. Needs python3 with numpy, scipy, opencv and pillow, and basisu 2.
# Usage from the repo root: sh src/world/vegetation/species/hero-grown/tools/make.sh SRC [preset]
# SRC holds mass-<family>-0.jpg, the generated crown masses.
set -e
T=src/world/vegetation/species/hero-grown/tools
A=${OUT:-public/__cursor/assets/vegetation}
C=.cache/hero-grown
${PYTHON:-python3} $T/bake.py "$1" $C $A/atlas/hero-grown ${2:-base}
node tools/eval/lib/node.mjs $T/pack.ts $C $A
node tools/eval/lib/node.mjs src/world/vegetation/runtime/tools/ktx2.ts --src=$A --only=hero-grown --family
# The game reads everything from one bundle; loose files in $A would take precedence over it.
B=$C/bundle
rm -rf $B
for d in atlas/hero-grown models/hero-grown runtime/ktx2/hero-grown; do mkdir -p $B/$d; cp $A/$d/* $B/$d/; done
node scripts/assets/pack.mjs create $B $A/hero-grown.pack.bin --mount=none --mode=whole
