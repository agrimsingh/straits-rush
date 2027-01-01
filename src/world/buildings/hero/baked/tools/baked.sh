#!/usr/bin/env bash
# Runs run.py in a private environment (needs uv, and basisu for KTX2). usage: baked.sh <site> <cmd> [args...]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${BAKED_WORK:-/tmp/baked}"
export PYTHONDONTWRITEBYTECODE=1
if [ -z "${PY:-}" ]; then
  if [ ! -x "$WORK/venv/bin/python" ]; then
    mkdir -p "$WORK"; uv venv -q -p 3.11 "$WORK/venv"
    VIRTUAL_ENV="$WORK/venv" uv pip install -q 'bpy==4.5.*' numpy scipy pillow fonttools opencv-python-headless
  fi
  PY="$WORK/venv/bin/python"
fi
exec "$PY" "$HERE/run.py" "$@"
