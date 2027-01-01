#!/bin/sh
# Fixed comparison set for the hero Mika.
#   capture.sh <vite url> <out dir> <old|new> <chase.json> [all|chase|studio]
# CHASE_IDS and QUALITIES narrow the chase set.
# Run from the root of the checkout being captured.
set -e
URL="$1"; OUT="$2"; SIDE="$3"; SHOTS="$4"; WHAT="${5:-all}"
Q='racer=mika&kart=quayside'
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"

if [ "$WHAT" != chase ]; then
  DIR="$(cd "$(dirname "$0")" && pwd)"
  node "$DIR/shoot.mjs" --url="$URL" --out="$OUT/$SIDE-"
  node "$DIR/shoot.mjs" --url="$URL" --out="$OUT/$SIDE-" --quality=medium --suffix=-medium --pick=relief-head,mika-rear,mika-tail
  node tools/vehicles/shoot.mjs --url="$URL" --query="$Q" --views=front34,rear34,side,chase --out="$OUT/$SIDE-sheet.jpg"
  node tools/vehicles/shoot.mjs --url="$URL" --query="$Q&scenario=drift" --video=6 --out="$OUT/$SIDE-clip.mp4"
  node tools/vehicles/shoot.mjs --url="$URL" --query="$Q&scenario=win" --views=close --video=6 --out="$OUT/$SIDE-clip-win.mp4"
fi
[ "$WHAT" = studio ] && exit 0

IDS="${CHASE_IDS:-esplanade,marina-night}"
DIR="$(cd "$(dirname "$0")" && pwd)"
for q in ${QUALITIES:-medium ultra}; do
  EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs "$DIR/chase.ts" --url "$URL" --quality "$q" --shots "$SHOTS" --pick "$IDS" --query "$Q" --out "$OUT/$SIDE-chase-"
done
