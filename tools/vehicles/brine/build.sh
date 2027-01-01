#!/bin/sh
# Bake Brine with the shared creature pipeline: tools/vehicles/brine/build.sh [--draft] [--clay out.jpg]
DIR="$(cd "$(dirname "$0")" && pwd)"
VENV="${CREATURE_VENV:-$HOME/.cache/straits-creatures-venv}"
[ -f "$VENV/.ready" ] || "$DIR/../creatures/run.sh" --help >/dev/null || exit 1
PYTHONPATH="$DIR/../creatures:$DIR" PYTHONDONTWRITEBYTECODE=1 NUMBA_CACHE_DIR="$VENV/numba" exec "$VENV/bin/python" "$DIR/build.py" "$@"
