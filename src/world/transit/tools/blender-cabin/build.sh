#!/bin/sh
# Rebuild a baked cabin: [STOCK=r151] build.sh [WORK_DIR] [OUT_DIR]. STOCK defaults to c951; stock.py lists the others.
# Needs Blender 4.2+ (brew install --cask blender), basisu, and Python 3 with numpy, scipy and pillow.
set -e
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../../../.." && pwd)
stock=${STOCK:-c951}
work=${1:-$root/out/blender-cabin-$stock}
out=${2:-$root/public/__cursor/assets/transit/cabin-$stock}
export PYTHONDONTWRITEBYTECODE=1
blender -b --python-exit-code 1 --python "$here/bake.py" -- --stock "$stock" --out "$work" --size "${SIZE:-2048}" --samples "${SAMPLES:-128}" $BAKE_ARGS
"${PYTHON:-python3}" "$here/finish.py" "$work"
node "$here/export.mjs" "$work" "$out"
