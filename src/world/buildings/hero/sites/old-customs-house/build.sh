#!/bin/sh
# Bakes Customs House. Usage: build.sh [bake|export|count|render] [args...]
# Inputs (pre-rendered rooms, sprites, boards, panorama) live in the store; override with BAKED_ART.
HERE="$(cd "$(dirname "$0")" && pwd)"
export BAKED_ART="${BAKED_ART:-.cache/studio/internal/buildings/hero/push/old-customs-house/data/baked-r1}"
CMD="${1:-bake}"; [ $# -gt 0 ] && shift
case "$CMD" in bake|export) [ $# -eq 0 ] && set -- /tmp/baked/old-customs-house ;; esac
exec "$HERE/../../baked/tools/baked.sh" old-customs-house "$CMD" "$@" --size=4096 --lsize=2048 --q=.4
