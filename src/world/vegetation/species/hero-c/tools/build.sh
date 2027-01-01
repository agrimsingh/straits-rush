#!/bin/sh
# Rebuild the hero-c atlases and baked models. Needs Chrome, Python with numpy, scipy and pillow, plus basisu and dwebp.
set -e
T=src/world/vegetation/species/hero-c/tools
A=${ASSETS:-public/__cursor/assets/vegetation}
PY=${PYTHON:-python3}
mkdir -p .cache/hero
[ -f .cache/hero/sheet.json ] || $PY $T/leaves.py .cache/hero
$PY $T/leaves2.py .cache/hero
$PY $T/leaves3.py .cache/hero
node $T/bake.mjs
$PY $T/pack.py .cache/hero/gbuf $A/atlas/hero-c
node $T/bake.mjs city
$PY $T/pack.py .cache/hero/gbuf-city $A/atlas/hero-c
node $T/bake.mjs shrubs
$PY $T/pack.py .cache/hero/gbuf-shrubs $A/atlas/hero-c
rm -f $A/atlas/hero-c/high.* $A/runtime/ktx2/hero-c/high.*
npm run -s headless -- $T/models.ts $A
npm run -s headless -- $T/cityModels.ts $A
npm run -s headless -- $T/shrubModels.ts $A
npm run -s headless -- $T/highModels.ts $A
node scripts/headless.mjs src/world/vegetation/runtime/tools/ktx2.ts --src=$A --only=hero-c --family
