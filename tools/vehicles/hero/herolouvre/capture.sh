#!/bin/sh
# Review captures of Louvre. Run from the root of the checkout being captured.
#   capture.sh <vite url> <out dir> <old|new> [all|studio|chase|views] [view ...]
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
URL="$1"; OUT="$2"; SIDE="$3"; WHAT="${4:-all}"
shift 3; [ $# -gt 0 ] && shift
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"
Q='racer=kip&kart=louvre'
want() { [ "$WHAT" = all ] || [ "$WHAT" = "$1" ]; }

if want studio; then
  node tools/vehicles/shoot.mjs --url="$URL" --query="$Q" --views=front34,rear34,side,chase --out="$OUT/$SIDE-sheet.jpg"
  node tools/vehicles/shoot.mjs --url="$URL" --query="$Q&scenario=drift" --video=6 --out="$OUT/$SIDE-clip.mp4"
fi
if want views || want studio; then
  node -e '
const v = require(process.argv[1]).views, only = process.argv.slice(2);
for (const [k, o] of Object.entries(v)) if (!only.length || only.includes(k)) console.log(k, o.query, JSON.stringify([o.cam]));
' "$DIR/views.json" "$@" | while read -r name q cam; do
    node tools/vehicles/karts/shoot.mjs --url="$URL" --size=960x640 --query="kart=louvre&scenario=still&quality=ultra&$q" --shots="$cam" --out="$OUT/$SIDE-$name.jpg" < /dev/null
  done
fi
if want chase; then
  for q in medium ultra; do
    EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs "$DIR/chase.ts" --url "$URL" --quality "$q" --out "$OUT/$SIDE-" ${1:+--pick "$1"}
  done
fi
