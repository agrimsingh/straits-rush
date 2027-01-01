#!/bin/sh
# Rebuilds vegetation/nightbough.pack.bin. Needs python3 with numpy, scipy, opencv and pillow, and a C compiler.
# Usage from the repo root: sh src/world/vegetation/nightbough/tools/make.sh [preview.jpg]
set -e
T=src/world/vegetation/nightbough/tools
A=${OUT:-public/__cursor/assets/vegetation}
C=${WORK:-.cache/nightbough}
mkdir -p $C
NB_CELLS=$C/cells.pkl PYTHONDONTWRITEBYTECODE=1 ${PYTHON:-python3} $T/bake.py public/__cursor/assets/vegetation/atlas/hero-b/bark.albedo.webp $C/pack $1
node scripts/assets/pack.mjs create $C/pack $A/nightbough.pack.bin --mount=none --mode=whole
