#!/bin/sh
# Bakes Kip (unless SKIP_BAKE=1) and writes the review captures to $1.
# URL=http://127.0.0.1:5173 reuses a running server; PREFIX=new- names the files.
set -e
OUT="${1:-out/kip}"
mkdir -p "$OUT"
[ -n "$SKIP_BAKE" ] || tools/vehicles/creatures/run.sh kip
U=${URL:+--url=$URL}
O="$OUT/$PREFIX"
Q='--query=racer=kip&kart=breezeblock&scenario=still'
node tools/vehicles/shoot.mjs $U "$Q" --views=front34,rear34,side,chase --out="${O}sheet.jpg"
node tools/vehicles/shoot.mjs $U "$Q" --views=portrait --size=1600x1200 --out="${O}portrait.jpg"
node tools/vehicles/shoot.mjs $U "$Q&light=night" --views=front34,chase --out="${O}night.jpg"
C="node tools/vehicles/kip/capture.mjs $U --kart=breezeblock"
$C --size=1600x1000 --out="${O}win.jpg" --shots='win@1.5|30;10;4.1;0;0.75;0.1'
$C --size=800x600 --cols=2 --out="${O}face.jpg" --shots='drive@1|35;6;1.3;0;1.03;0.12,drive@1|90;4;1.2;0;1.04;0.12,drive@1|0;5;1.3;0;1.03;0.12,drive@1|160;10;1.6;0;0.98;0.15'
$C --size=800x600 --cols=2 --labels --out="${O}poses.jpg" --shots='select@1.2|30;8;2.8;0;0.9;0.1,hit@0.5|35;10;3.0;0;0.95;0.1,win@1.5|145;15;3.4;0;0.85;0.3,win@1.5|60;6;2.2;0;1.0;0.1,select@1.2|80;6;2.4;0;0.9;0.1,hit@1.0|35;10;3.0;0;0.95;0.1'
$C --size=800x600 --cols=2 --out="${O}tail.jpg" --shots='drive@1|125;20;2.0;0;0.68;0.8,drive@1|90;6;2.0;0;0.68;0.8,drive@1|160;35;2.0;0;0.68;0.8,drive@1|180;12;2.8;0;0.85;0.3'
$C --reel --out="${O}motion.mp4"
if [ -n "$URL" ]; then
  node tools/vehicles/ingame.mjs $U '--query=sandbox=vehicle&racer=kip&kart=breezeblock' --out="$OUT/engine-tmp"
  mv "$OUT/engine-tmp/a.jpg" "${O}engine.jpg" && rmdir "$OUT/engine-tmp"
fi
