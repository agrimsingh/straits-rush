#!/bin/sh
# Reference-matched studio views: views.sh <vite url> <out dir> <old|new> [name ...]
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
URL="$1"; OUT="$2"; SIDE="$3"; shift 3
mkdir -p "$OUT"
node -e '
const v = require(process.argv[1]), only = process.argv.slice(2);
for (const [k, o] of Object.entries(v)) if (!only.length || only.includes(k)) console.log(k, o.query, JSON.stringify([o.cam]));
' "$DIR/views.json" "$@" | while read -r name q cam; do
  node tools/vehicles/karts/shoot.mjs --url="$URL" --size=960x640 --query="kart=quayside&scenario=still&quality=ultra&$q" --shots="$cam" --out="$OUT/$SIDE-$name.jpg" < /dev/null
done
