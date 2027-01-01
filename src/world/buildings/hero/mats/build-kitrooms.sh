#!/usr/bin/env bash
# Regenerates the kit room library. Run `HERO_MATS_TIER=high build.sh <out> rooms` first: it supplies the first 48 rooms.
# usage: build-kitrooms.sh [outDir]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../../../.." && pwd)"
OUT="${1:-$ROOT/public/__cursor/assets/buildings/rooms}"
export HERO_MATS_CACHE="${HERO_MATS_CACHE:-/tmp/hero-mats-cache}" HERO_MATS_TIER=high PYTHONDONTWRITEBYTECODE=1
PY="$HERO_MATS_CACHE/venv/bin/python"
RAW="$HERO_MATS_CACHE/work-high/trades"
"$PY" "$HERE/tradeprints.py"
"${BLENDER:-blender}" -b --python-exit-code 1 --python "$HERE/trades.py" -- "$RAW" 768 "${HERO_SAMPLES:-24}" > "$HERO_MATS_CACHE/trades.log" 2>&1 \
  || { tail -30 "$HERO_MATS_CACHE/trades.log"; exit 1; }
"${BLENDER:-blender}" -b --python-exit-code 1 --python "$HERE/roomdepth.py" -- "$HERO_MATS_CACHE/work-high/geo" 512 > "$HERO_MATS_CACHE/roomdepth.log" 2>&1 \
  || { tail -30 "$HERO_MATS_CACHE/roomdepth.log"; exit 1; }
"${BLENDER:-blender}" -b --python-exit-code 1 --python "$HERE/roomslices.py" -- "$HERO_MATS_CACHE/work-high/slices" 384 12 > "$HERO_MATS_CACHE/roomslices.log" 2>&1 \
  || { tail -30 "$HERO_MATS_CACHE/roomslices.log"; exit 1; }
"$PY" "$HERE/kitrooms.py" "$RAW" "$OUT"
"$PY" "$HERE/roomlayers.py"
echo "Wrote $OUT"
