#!/bin/sh
# tools/lookdev/robinson/capture.sh OUT [extra eval flags]
OUT=$1; shift
S=tools/lookdev/robinson/shots.json
pick() { node -e 'const d=require("./'$S'");console.log(d.shots.filter(s=>eval(process.argv[1])).map(s=>s.id).join(","))' "$1"; }
# A lost WebGL context on the capture VM is retried in a fresh browser.
run() { for i in 1 2 3 4; do node tools/eval/lib/node.mjs tools/lookdev/run.ts --shots $S --track chinatown-sprint "$@" && return 0; done; return 1; }
run --quality medium --pick "$(pick 's.kind=="chase"&&s.quality=="medium"')" --out $OUT/medium "$@"
run --quality medium --race-photos --pick "$(pick 's.kind!="chase"')" --out $OUT/match "$@"
[ -n "$NO_ULTRA" ] || run --quality ultra --pick "$(pick 's.quality=="ultra"')" --out $OUT/ultra "$@"
