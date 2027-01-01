#!/bin/sh
# Regenerates every hero asset: build.sh [outDir] [cacheDir]
# Needs Blender, python3 with numpy and pillow, and the repo's node_modules.
set -e
T="$(cd "$(dirname "$0")" && pwd)"
OUT="${1:-$T/../../../../../public/__cursor/assets/roads/hero}"
CACHE="${2:-${TMPDIR:-/tmp}/roads-hero}"
mkdir -p "$OUT" "$CACHE"
"${PYTHON:-python3}" "$T/textures.py" "$CACHE/scans" "$CACHE/tex"
node "$T/encode.mjs" "$CACHE/tex" "$OUT"
blender -b --factory-startup --python-exit-code 1 -P "$T/build.py" -- "$OUT/models.bin"
