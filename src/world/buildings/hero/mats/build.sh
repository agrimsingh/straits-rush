#!/usr/bin/env bash
# Regenerates the hero material and interior library.
# usage: build.sh [outDir] [materials|rooms|all]
# HERO_MATS_TIER=high builds the richer variant for the high and ultra quality levels.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../../../.." && pwd)"
if [ "${HERO_MATS_TIER:-}" = high ]; then
  LIB=mats-high; WORK=work-high; MATS=high.py; RES=1024; SPP=32; SHEETS=sheets-high
else
  LIB=mats; WORK=work; MATS=materials.py; RES=448; SPP=24; SHEETS=sheets
fi
OUT="${1:-$ROOT/public/__cursor/assets/buildings/hero/$LIB}"
STEP="${2:-all}"
export HERO_MATS_CACHE="${HERO_MATS_CACHE:-/tmp/hero-mats-cache}"
export PYTHONDONTWRITEBYTECODE=1
mkdir -p "$HERO_MATS_CACHE" "$OUT"
OUT="$(cd "$OUT" && pwd)"

command -v "${BASISU:-basisu}" >/dev/null || { echo "basisu not found (brew install basis_universal)"; exit 1; }
VENV="$HERO_MATS_CACHE/venv"
if [ ! -x "$VENV/bin/python" ]; then
  if command -v uv >/dev/null; then uv venv -q "$VENV"; VIRTUAL_ENV="$VENV" uv pip install -q numpy scipy pillow opencv-python-headless
  else python3 -m venv "$VENV"; "$VENV/bin/pip" install -q numpy scipy pillow opencv-python-headless; fi
fi
PY="$VENV/bin/python"
ONLY=""
if [ "$STEP" != rooms ]; then "$PY" "$HERE/$MATS"; ONLY="albedo normal orm"; fi
if [ "$STEP" != materials ]; then
  "$PY" "$HERE/room_assets.py"
  "${BLENDER:-blender}" -b --python-exit-code 1 --python "$HERE/scenes.py" -- "$HERO_MATS_CACHE/$WORK/raw" "${HERO_RENDER_RES:-$RES}" "${HERO_SAMPLES:-$SPP}" > "$HERO_MATS_CACHE/blender.log" 2>&1 \
    || { tail -30 "$HERO_MATS_CACHE/blender.log"; exit 1; }
  "$PY" "$HERE/rooms.py"
  ONLY="$ONLY rooms"
fi
# shellcheck disable=SC2086
"$PY" "$HERE/encode.py" "$OUT" $ONLY
"$PY" "$HERE/attribution.py"
"$PY" "$HERE/sheet.py" "$HERO_MATS_CACHE/$SHEETS"
echo "Wrote $OUT; contact sheets in $HERO_MATS_CACHE/$SHEETS"
