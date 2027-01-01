#!/bin/sh
# Runs the creature builder in a cached virtualenv outside the repo.
DIR="$(cd "$(dirname "$0")" && pwd)"
VENV="${CREATURE_VENV:-$HOME/.cache/straits-creatures-venv}"
if [ ! -f "$VENV/.ready" ]; then
  if command -v uv >/dev/null 2>&1; then
    uv venv -q --allow-existing --python 3.12 "$VENV" && VIRTUAL_ENV="$VENV" uv pip install -q -r "$DIR/requirements.txt" || exit 1
  else
    python3 -m venv "$VENV" && "$VENV/bin/pip" install -q -r "$DIR/requirements.txt" || exit 1
  fi
  touch "$VENV/.ready"
fi
PYTHONDONTWRITEBYTECODE=1 NUMBA_CACHE_DIR="$VENV/numba" exec "$VENV/bin/python" "$DIR/build.py" "$@"
