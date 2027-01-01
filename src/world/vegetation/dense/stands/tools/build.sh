#!/bin/sh
# Rebuild the asset pack of the authored palm stands. Needs python3 with numpy, scipy and Pillow.
# sh src/world/vegetation/dense/stands/tools/build.sh [out.pack.bin]
set -e
here=$(dirname "$0")
out=${1:-public/__cursor/assets/vegetation/dense/stands.pack.bin}
tmp=$(mktemp -d)
export PYTHONDONTWRITEBYTECODE=1
${PYTHON:-python3} "$here/atlas.py" "$tmp"
${PYTHON:-python3} "$here/atlas2.py" "$tmp"
cp "$here/layout.json" "$tmp/"
mkdir -p "$(dirname "$out")"
node scripts/assets/pack.mjs create "$tmp" "$out" --mode=whole --mount=none
rm -rf "$tmp"
