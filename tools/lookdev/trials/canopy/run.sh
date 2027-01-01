#!/bin/sh
# Regenerates the Hokien canopy mask from the dapple photographs in SRC.
# For another sun: run.sh WORK SRC --hour 15   or   run.sh WORK SRC --sun x,y,z
set -e
T=$(dirname "$0"); W=$1; SRC=$2; shift 2
HOUR=10; [ "$1" = --hour ] && { HOUR=$2; shift 2; }
D=public/__cursor/assets/lookdev/trials/canopy
mkdir -p "$W" $D
[ -f "$W/trees-$HOUR.json" ] || node tools/eval/lib/node.mjs "$T/export.ts" --hour "$HOUR" --out "$W/trees-$HOUR.json"
python3 "$T/photo.py" "$W/trees-$HOUR.json" "$SRC" "$W/mask-$HOUR" "$@"
python3 "$T/pack.py" "$W/mask-$HOUR" $D/hokien.bin
