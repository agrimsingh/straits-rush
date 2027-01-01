#!/usr/bin/env bash
# Regenerates the Blender models and baked relief of the Bank of China site.
# usage: build.sh [outDir]   (needs uv; fonts are SIL OFL: Bakudai and Libre Baskerville)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${1:-.cache/studio/internal/buildings/hero/push/boc/data}"
WORK="${BOC_WORK:-/tmp/boc-work}"
export PYTHONDONTWRITEBYTECODE=1
mkdir -p "$OUT" "$WORK/fonts" "$WORK/tiles"
if [ ! -x "$WORK/venv/bin/python" ]; then
  uv venv -q -p 3.11 "$WORK/venv"
  VIRTUAL_ENV="$WORK/venv" uv pip install -q 'bpy==4.5.*' numpy scipy pillow scikit-image fonttools opencv-python-headless
fi
PY="$WORK/venv/bin/python"; F="$WORK/fonts"
[ -s "$F/bakudai.ttf" ] || curl -sfL -o "$F/bakudai.ttf" https://github.com/max32002/bakudaifont/raw/master/tw/Bakudai-Bold.ttf
[ -s "$F/libre.ttf" ] || curl -sfL -o "$F/libre.ttf" 'https://github.com/google/fonts/raw/main/ofl/librebaskerville/LibreBaskerville%5Bwght%5D.ttf'
"$PY" "$HERE/lion.py" "$OUT" "$WORK/tiles" > "$WORK/lion.log" 2>&1 || { tail -20 "$WORK/lion.log"; exit 1; }
"$PY" "$HERE/pieces.py" "$F" "$OUT"
"$PY" "$HERE/relief.py" "$F" "$WORK/tiles" all > "$WORK/relief.log" 2>&1 || { tail -20 "$WORK/relief.log"; exit 1; }
"$PY" "$HERE/../../../sculpt/pack.py" "$WORK/tiles" "$OUT"
