#!/bin/sh
# Runs a kit script in a cached virtualenv outside the repo: run.sh build.py [args]
DIR="$(cd "$(dirname "$0")" && pwd)"
VENV="${KIT_VENV:-$HOME/.cache/straits-creatures-venv}"
if [ ! -f "$VENV/.ready" ]; then
  uv venv -q --allow-existing --python 3.12 "$VENV" && VIRTUAL_ENV="$VENV" uv pip install -q -r "$DIR/../../vehicles/creatures/requirements.txt" || exit 1
  touch "$VENV/.ready"
fi
S="$1"; shift
PYTHONDONTWRITEBYTECODE=1 NUMBA_CACHE_DIR="$VENV/numba" exec "$VENV/bin/python" "$DIR/$S" "$@"
