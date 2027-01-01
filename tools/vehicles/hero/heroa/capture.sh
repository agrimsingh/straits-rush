#!/bin/sh
# Fixed comparison set for the hero rebuild.
#   capture.sh <vite url> <out dir> <old|new> <chase.json> [all|chase|studio]
# Run from the root of the checkout being captured.
set -e
URL="$1"; OUT="$2"; SIDE="$3"; SHOTS="$4"; WHAT="${5:-all}"
Q='racer=mika&kart=quayside'
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"

if [ "$WHAT" != chase ]; then
  node tools/vehicles/shoot.mjs --url="$URL" --query="$Q" --views=front34,rear34,side,chase --out="$OUT/$SIDE-sheet.jpg"
  node tools/vehicles/shoot.mjs --url="$URL" --query="$Q&scenario=drift" --video=6 --out="$OUT/$SIDE-clip.mp4"
fi
[ "$WHAT" = studio ] && exit 0

IDS=$(node -e 'console.log(require(process.argv[1]).shots.map((s) => s.id).join(","))' "$SHOTS")
for q in medium ultra; do
  D="$OUT/raw-$SIDE-$q"; pick="$IDS"
  for try in 1 2 3; do
    EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs tools/lookdev/run.ts --url "$URL" --quality "$q" --shots "$SHOTS" --pick "$pick" --px 1280 --query "$Q" --out "$D" || true
    pick=""
    for id in $(echo "$IDS" | tr , ' '); do
      f="$D/renders/$id.jpg"
      # Blank frames compress to almost nothing.
      if [ -f "$f" ] && [ "$(wc -c < "$f")" -gt 30000 ]; then cp "$f" "$OUT/$SIDE-chase-$id-$q.jpg"
      else pick="$pick${pick:+,}$id"; fi
    done
    [ -z "$pick" ] && break
    echo "retrying $q: $pick"
  done
  [ -n "$pick" ] && { echo "missing $q: $pick"; exit 1; }
done
exit 0
