#!/bin/bash
# Rebuild one suited driver: tools/vehicles/hero/herodriver/build.sh nadia [extra build.py flags]
# Needs Blender 5.x, node and uv (or pip) for the Python packages Blender lacks.
set -e
ID=${1:-nadia}; shift || true
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../../../.." && pwd)
CACHE=${HD_CACHE:-$HOME/.cache/herodriver}; WORK=$CACHE/$ID
BLENDER=${BLENDER:-blender}
mkdir -p "$WORK"
PYV=$($BLENDER -b --python-expr "import sys;print('PYV%d.%d'%sys.version_info[:2])" | sed -n 's/^PYV//p')
DEPS=$CACHE/deps-$PYV
if [ ! -d "$DEPS/scipy" ]; then
  if command -v uv >/dev/null; then uv pip install -q --python "$PYV" --target "$DEPS" -r "$HERE/requirements.txt"
  else python3 -m pip install -q --target "$DEPS" -r "$HERE/requirements.txt"; fi
fi
python3 "$HERE/scans.py" "$CACHE/scans"
cd "$ROOT"
node tools/eval/lib/node.mjs "$HERE/export.ts" "$ID" "$WORK/spec.json"
OUT=$(sed -n "s/.*asset: '\([^']*\)'.*/\1/p" "src/vehicles/racers/$ID/racer.model.ts")
OUT=${HD_OUT:-public/__cursor/assets/${OUT:-vehicles/hero/herodriver/$ID-r1.bin}}
$BLENDER -b --python-exit-code 1 -P "$HERE/build.py" -- --spec "$WORK/spec.json" --work "$WORK" --scans "$CACHE/scans" --deps "$DEPS" --out "$OUT" "$@"
