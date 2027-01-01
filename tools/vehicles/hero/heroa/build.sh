#!/bin/sh
# Build hero assets in Blender.
#   tools/vehicles/hero/heroa/build.sh [quayside mika ...] [--draft] [--recompose]
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
CACHE="${HEROA_CACHE:-$HOME/.cache/heroa}"
BLENDER="${BLENDER:-blender}"
command -v "$BLENDER" >/dev/null || { echo "Blender not found: brew install --cask blender"; exit 1; }

if [ ! -d "$CACHE/bpy-site/scipy" ]; then
  PY=$("$BLENDER" -b --factory-startup --python-expr 'import sys; print("PY=" + sys.executable)' | sed -n 's/^PY=//p')
  NV=$("$BLENDER" -b --factory-startup --python-expr 'import numpy; print("NV=" + numpy.__version__)' | sed -n 's/^NV=//p')
  if command -v uv >/dev/null; then
    uv pip install -q --python "$PY" --target "$CACHE/bpy-site" scipy pillow xatlas scikit-image "numpy==$NV"
  else
    "$PY" -m ensurepip >/dev/null 2>&1 || true
    "$PY" -m pip install -q --target "$CACHE/bpy-site" scipy pillow xatlas scikit-image "numpy==$NV"
  fi
  rm -rf "$CACHE/bpy-site/numpy" "$CACHE/bpy-site"/numpy-* "$CACHE/bpy-site/numpy.libs"
fi
PYTHONDONTWRITEBYTECODE=1 python3 "$DIR/scans.py"

names=""; flags=""
for a in "$@"; do case "$a" in --*) flags="$flags $a" ;; *) names="$names $a" ;; esac; done
[ -z "$names" ] && names=$(cd "$DIR/assets" && ls *.py | sed 's/\.py$//')
for n in $names; do
  "$BLENDER" -b --factory-startup --python-exit-code 1 --python "$DIR/run.py" -- "$n" $flags
done
