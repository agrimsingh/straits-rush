#!/bin/bash
# Bake every phone kart asset. usage: bash tools/phone/karts/bake.sh [path/to/encode.sh]
set -e
cd "$(dirname "$0")/../../.."
ENC=${1:-tools/phone/tex/encode.sh}
OUT=public/__cursor/assets/phone/karts
rm -rf out/bake out/tex; mkdir -p out/bake out/tex "$OUT"
node tools/phone/karts/run.mjs bake --out=out/bake
rm -f "$OUT"/*
cp out/bake/*.bin "$OUT"/
cp out/bake/atlas.png out/atlas.png
mv out/bake/atlas.png out/bake/own out/tex/
cat > out/rules.json <<'J'
{ "atlas.png": { "codec": "etc1s", "q": 200 }, "own/*-col.png": { "codec": "etc1s", "q": 220, "max": 1024 }, "own/*-srf.png": { "codec": "etc1s", "kind": "linear", "q": 220, "max": 1024 } }
J
bash "$ENC" out/tex --out="$OUT" --no-alpha --force --rules=out/rules.json
