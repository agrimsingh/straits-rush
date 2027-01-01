#!/bin/bash
# Bakes the cluster and packs it into one asset file.  pack.sh WORK NAME [key=value ...]
# With KTX_ENCODER set the maps are compressed to KTX2.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/../../../.."
W="$1"; N="$2"; shift 2
rm -rf "$W"; PYTHONDONTWRITEBYTECODE=1 python3 "$HERE/model.py" "$W" "$@"
mkdir -p "$W/pack"; cp "$W"/lod*.bin "$W/site.json" "$W"/*.png "$W/pack/"
if [ -n "${KTX_ENCODER:-}" ]; then node "$HERE/ktx.mjs" "$W/pack" | grep " kB$"; fi
mkdir -p "$ROOT/public/__cursor/assets/lookdev/sky/canning-b"
node "$ROOT/scripts/assets/pack.mjs" create "$W/pack" "$ROOT/public/__cursor/assets/lookdev/sky/canning-b/$N.pack.bin" --mode=whole
