#!/bin/sh
# Bakes Lumi (unless SKIP_BAKE=1) and writes the review captures to $1.
# URL=http://127.0.0.1:5173 reuses a running server; PREFIX=new- names the files.
set -e
OUT="${1:-out/lumi}"
mkdir -p "$OUT"
[ -n "$SKIP_BAKE" ] || tools/vehicles/creatures/run.sh lumi
U=${URL:+--url=$URL}
O="$OUT/$PREFIX"
Q='--query=racer=lumi&kart=quayside&scenario=still'
node tools/vehicles/shoot.mjs $U "$Q" --views=front34,rear34,side,chase --out="${O}sheet.jpg"
node tools/vehicles/shoot.mjs $U "$Q" --views=portrait --size=1600x1200 --out="${O}portrait.jpg"
node tools/vehicles/shoot.mjs $U "$Q&light=night" --views=front34,chase --out="${O}night.jpg"
C="node tools/vehicles/lumi/capture.mjs $U"
$C --size=1600x1000 --out="${O}glide.jpg" --shots='glide@1.6|28;6;4.6;0;0.9;0'
$C --size=1600x1000 --out="${O}cheer.jpg" --shots='cheer@1.0|18;10;3.8;0;0.72;0'
$C --size=800x600 --cols=2 --out="${O}face.jpg" --shots='idle@0.6|0;4;1.0;0;0.93;0.1,idle@0.6|80;4;1.0;0;0.93;0.1,select@0.7|10;5;0.8;0;0.94;0.1,win@1.5|15;10;1.3;0.5;1.15;0.05'
$C --size=800x600 --cols=2 --labels --out="${O}poses.jpg" --shots='win@1.5|12;10;3.3;0;0.88;0,win@1.5|150;20;3.3;0;0.88;0.1,hit@0.6|18;10;2.2;0;0.85;0,select@1.7|25;10;3.1;0;0.82;0,drive@1|55;28;2.2;0.05;0.7;0,glide@1.6|150;6;3.8;0;0.95;0.1'
$C --reel --out="${O}motion.mp4"
