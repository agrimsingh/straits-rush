#!/bin/sh
# Builds creature coats in the creature builder's virtualenv.  run.sh mika boro vela --variant a,b
DIR="$(cd "$(dirname "$0")" && pwd)"
VENV="${CREATURE_VENV:-$HOME/.cache/straits-creatures-venv}"
[ -f "$VENV/.ready" ] || "$DIR/../creatures/run.sh" -h >/dev/null
PYTHONDONTWRITEBYTECODE=1 NUMBA_CACHE_DIR="$VENV/numba" exec "$VENV/bin/python" "$DIR/build.py" "$@"
