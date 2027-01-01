#!/bin/sh
# Build the asset pack of the stands added on the remaining stretches of supertree-loop.
# sh src/world/vegetation/dense/stands/tools/build3.sh [trees] [out.pack.bin]
# `trees` is a folder or an earlier pack holding trees.json, leaves.json, albedo.ktx2, surface.ktx2 and the grown tree models.
set -e
here=$(dirname "$0")
out=${2:-public/__cursor/assets/vegetation/dense/stands-gaps.pack.bin}
src=${1:-$out}
py=${PYTHON:-python3}
tmp=$(mktemp -d)
if [ -f "$src" ]; then node scripts/assets/pack.mjs extract "$src" "$tmp.src" >/dev/null; src=$tmp.src; fi
export PYTHONDONTWRITEBYTECODE=1
$py "$here/atlas2.py" "$tmp"
$py "$here/atlas3.py" "$tmp"
cp "$here/gaps.json" "$tmp/"
cp "$src/leaves.json" "$src/albedo.ktx2" "$src/surface.ktx2" "$tmp/"
$py - "$here/gaps.json" "$src" "$tmp" <<'P'
import json, shutil, sys
used = set(json.load(open(sys.argv[1]))['models'])
trees = [t for t in json.load(open(sys.argv[2] + '/trees.json'))['trees'] if t['file'][:-4] in used]
for t in trees: shutil.copy(sys.argv[2] + '/' + t['file'], sys.argv[3])
json.dump({'trees': trees}, open(sys.argv[3] + '/trees.json', 'w'))
P
mkdir -p "$(dirname "$out")"
node scripts/assets/pack.mjs create "$tmp" "$out" --mode=whole --mount=none
rm -rf "$tmp" "$tmp.src"
