#!/bin/sh
# Review captures: tools/vehicles/brine/capture.sh <vite url> <out dir> [reference photo dir]
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
URL="$1"; OUT="$2"; REFS="$3"
VENV="${CREATURE_VENV:-$HOME/.cache/straits-creatures-venv}"
mkdir -p "$OUT"
v() { node "$DIR/views.mjs" --url="$URL" "$@"; }

node "$DIR/../shoot.mjs" --url="$URL" --query='racer=brine&kart=quayside' --views=front34,rear34,side,chase --out="$OUT/sheet.jpg"
v --shots='[28,16,1.9,0.66,30]' --size=1400x1100 --out="$OUT/portrait.jpg"
v --solo=1 --size=700x580 --shots='[0,8,2.2,0.6,30];[40,18,2.2,0.6,30];[90,8,2.2,0.6,30];[160,30,2.2,0.6,30]' --out="$OUT/turnaround.jpg"
v --size=700x580 --shots='[90,8,2.4,0.62,30];[150,40,2.4,0.62,30];[30,25,2.5,0.62,30]@steer:1;[30,25,2.5,0.62,30]@steer:-1' --out="$OUT/fit.jpg"
v --cols=3 --size=600x500 --shots='[28,18,2.4,0.65,30]@lod:0;[28,18,2.4,0.65,30]@lod:1;[28,18,2.4,0.65,30]@lod:2' --out="$OUT/lods.jpg"
v --query='scenario=still&light=night' --size=1200x800 --shots='[28,16,2.4,0.66,30]' --out="$OUT/night.jpg"
v --video=10 --out="$OUT/emotes.mp4"

if [ -n "$REFS" ]; then
  v --solo=1 --labels=0 --cols=1 --size=800x600 --shots='[0,68,2.1,0.66,30];[0,10,2.0,0.64,30];[35,25,2.6,0.66,30]@win:1.0' --out="$OUT/renders.jpg"
  "$VENV/bin/python" - "$REFS" "$OUT" <<'PY'
import sys
from PIL import Image, ImageOps
refs, out = sys.argv[1:]
sheet = Image.new('RGB', (1600, 1800), '#141414')
sheet.paste(Image.open(f'{out}/renders.jpg'), (800, 0))
for i, (name, cy) in enumerate((('inat-479895537', 0.5), ('inat-455857892', 0.62), ('inat-266538782', 0.62))):
    im = Image.open(f'{refs}/{name}.jpg').convert('RGB')
    sheet.paste(ImageOps.fit(im, (800, 600), centering=(0.5, cy)), (0, i * 600))
sheet.save(f'{out}/reference-comparison.jpg', quality=90)
PY
  rm "$OUT/renders.jpg"
fi
