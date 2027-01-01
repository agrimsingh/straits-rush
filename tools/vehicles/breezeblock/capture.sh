#!/bin/sh
# Review captures: tools/vehicles/breezeblock/capture.sh <vite url> <out dir>
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
URL="$1"; OUT="$2"
mkdir -p "$OUT"
STOCK='kart=breezeblock&racer=none&scenario=still&stock=1'
MIKA='kart=breezeblock&racer=mika&scenario=still'
k() { node "$DIR/../karts/shoot.mjs" --url="$URL" "$@"; }
v() { node "$DIR/views.mjs" --url="$URL" "$@"; }

k --query="$STOCK" --shots='["front34","rear34","side","chase"]' --out="$OUT/sheet.jpg"
k --query="$STOCK" --shots='[[35,16,2.1,0.38,32,0.15,-0.5]]' --out="$OUT/closeup.jpg"
k --query="$STOCK" --shots='[[150,16,2.2,0.45,32,0.1,0.6]]' --out="$OUT/closeup-rear.jpg"
k --query="$STOCK" --shots='[[40,38,1.5,0.33,32,0.3,-0.55],[70,14,1.4,0.33,32,0.6,0]]' --out="$OUT/details.jpg"
k --query="$MIKA" --shots='[[35,14,3.8,0.5],[145,20,3.8,0.5],[90,5,3.8,0.5],[180,14,3.8,0.55]]' --out="$OUT/fit-mika.jpg"
k --query="$MIKA" --shots='[{"v":[140,24,6.4,0.9],"s":{"glide":1}},{"v":[135,32,4.6,0.3],"s":{"water":1}}]' --out="$OUT/glide-water.jpg"
k --query="$STOCK&light=night" --shots='[[35,12,3.8,0.42],[150,14,3.8,0.42]]' --out="$OUT/night.jpg"
v --mode=liveries --out="$OUT/liveries.jpg"
v --mode=lods --out="$OUT/lods.jpg"
k --query="$STOCK" --video=8 --out="$OUT/motion.mp4"
g() { node "$DIR/../ingame.mjs" --url="$URL" --query='autoplay=1&time=19:24&kart=breezeblock&racer=mika' --steps='[["ingame-1924","advance:5.5"]]' --out="$OUT"; }
# A fresh vite server may re-optimise dependencies during the first load.
g || g
