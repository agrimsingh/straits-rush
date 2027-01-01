#!/bin/sh
# Build the hero Mika (r2). Generated source images live outside git in $TRIAL_SRC (~/.cache/trialmika/src).
#   build.sh guide [view ...]   model and render guides for the image generator
#   build.sh                    model, bake, project and pack the medium and ultra builds
#   build.sh recompose          project and pack again from the cached bake
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
VENV="${CREATURE_VENV:-$HOME/.cache/straits-creatures-venv}"
[ -x "$VENV/bin/python" ] || { echo "Run tools/vehicles/creatures/run.sh once to create $VENV"; exit 1; }
export PYTHONDONTWRITEBYTECODE=1 NUMBA_CACHE_DIR="$VENV/numba"
if [ "$1" = recompose ]; then exec "$VENV/bin/python" "$DIR/build.py"; fi
rm -f "${HEROA_CACHE:-$HOME/.cache/heroa}"/work/trialmika/z-*.npz
"$VENV/bin/python" "$DIR/model.py"
if [ "$1" = guide ]; then
  "${BLENDER:-blender}" -b --factory-startup --python-exit-code 1 --python "$DIR/bake.py" -- "$@"
else
  "${BLENDER:-blender}" -b --factory-startup --python-exit-code 1 --python "$DIR/bake.py" -- bake
  "$VENV/bin/python" "$DIR/build.py"
fi
